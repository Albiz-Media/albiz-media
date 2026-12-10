import { NextRequest, NextResponse } from "next/server";
import { getAuthUser, unauthorized } from "@/app/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { sendViaSMTP, isSuppressed } from "@/app/lib/email";
import { EMAIL_TEMPLATES } from "@/app/lib/email-templates";

// Backs app/admin/emails — the page has always called this route, but it was
// never implemented, so template previews and test sends returned 404. It is
// the operator surface for verifying a provider switch end to end.

// GET — every transactional template, rendered with preview data.
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();
  if (user.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const templates = EMAIL_TEMPLATES.map(template => {
    const { subject, html } = template.preview();
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      subject,
      html,
    };
  });

  return NextResponse.json({ templates });
}

// POST — send one template to a chosen address.
//
// Goes through sendViaSMTP rather than sendEmail on purpose: sendEmail swallows
// failures into the retry queue, which is right for real traffic and useless
// for a test. Here the SMTP error is the answer, so it is returned verbatim.
export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return unauthorized();
  if (user.role !== "ADMIN") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const limit = await rateLimit(`email-test:${user.id}`, 10, 15 * 60_000);
  if (limit.error) return NextResponse.json(limit.error, { status: 429 });

  const body = await req.json().catch(() => ({}));
  const templateId = String(body.templateId ?? "").trim();
  const to = String(body.to ?? "").trim();

  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json({ error: "A valid recipient address is required" }, { status: 400 });
  }

  const template = EMAIL_TEMPLATES.find(entry => entry.id === templateId);
  if (!template) {
    return NextResponse.json({ error: `Unknown template "${templateId}"` }, { status: 404 });
  }

  // sendViaSMTP returns silently for a suppressed address, which would look
  // like a successful test. Say so instead.
  if (await isSuppressed(to)) {
    return NextResponse.json(
      { error: "That address is on the suppression list, so nothing was sent" },
      { status: 409 }
    );
  }

  const { subject, html } = template.preview();

  try {
    // templateKey is the real one, so the test arrives from the same sender
    // identity as production mail for this template.
    await sendViaSMTP({
      to,
      subject: `[TEST] ${subject}`,
      html,
      stream: "outbound",
      templateKey: template.id,
      tag: template.id,
    });
    return NextResponse.json({ success: true, sentTo: to, templateId: template.id });
  } catch (error) {
    const err = error as { code?: string; response?: string; message?: string };
    return NextResponse.json(
      {
        error: `${err?.code ?? "SEND_FAILED"}: ${String(err?.response ?? err?.message ?? error).slice(0, 300)}`,
      },
      { status: 502 }
    );
  }
}
