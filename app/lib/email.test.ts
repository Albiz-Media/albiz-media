import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  sendMailMock,
  createTransportMock,
  emailSuppressionFindUnique,
  emailLogCreate,
  emailLogUpdate,
  enqueueMock,
} = vi.hoisted(() => {
  const sendMailMock = vi.fn();
  return {
    sendMailMock,
    createTransportMock: vi.fn().mockReturnValue({ sendMail: sendMailMock }),
    emailSuppressionFindUnique: vi.fn(),
    emailLogCreate: vi.fn(),
    emailLogUpdate: vi.fn(),
    enqueueMock: vi.fn(),
  };
});

vi.mock("nodemailer", () => ({
  createTransport: createTransportMock,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    emailSuppression: { findUnique: emailSuppressionFindUnique },
    emailLog: { create: emailLogCreate, update: emailLogUpdate },
  },
}));

vi.mock("@/lib/job-queue", () => ({ enqueue: enqueueMock }));

import { sendEmail, sendViaSMTP, isSuppressed, resetTransport } from "@/app/lib/email";
import { resetMailConfig } from "@/lib/mail/config";

describe("email pipeline", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createTransportMock.mockReturnValue({ sendMail: sendMailMock });

    for (const key of Object.keys(process.env)) {
      if (key.startsWith("SMTP_")) delete process.env[key];
    }
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_SECURE = "true";
    process.env.SMTP_USER = "test@gmail.com";
    process.env.SMTP_PASS = "test-pass";
    process.env.SMTP_FROM = "notifications@mail.albizmedia.com";
    process.env.SMTP_FROM_NAME = "Albiz";

    delete process.env.EMAIL_MODE;

    resetMailConfig();
    resetTransport();

    emailSuppressionFindUnique.mockResolvedValue(null);
    sendMailMock.mockResolvedValue({ messageId: "msg-1" });
    enqueueMock.mockResolvedValue("job-id");
    emailLogUpdate.mockResolvedValue({});
  });

  describe("isSuppressed", () => {
    it("returns false when the address has no suppression row", async () => {
      emailSuppressionFindUnique.mockResolvedValue(null);
      await expect(isSuppressed("user@example.com")).resolves.toBe(false);
    });

    it("returns true and lowercases/trims before lookup", async () => {
      emailSuppressionFindUnique.mockResolvedValue({ email: "user@example.com" });
      await expect(isSuppressed(" User@Example.com ")).resolves.toBe(true);
      expect(emailSuppressionFindUnique).toHaveBeenCalledWith({
        where: { email: "user@example.com" },
        select: { email: true },
      });
    });
  });

  describe("sendViaSMTP", () => {
    it("prints instead of sending when EMAIL_MODE=console", async () => {
      process.env.EMAIL_MODE = "console";
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      await sendViaSMTP({ to: "user@example.com", subject: "Invite", html: "<a href='https://x.test/a?token=1&amp;b=2'>Join</a>" });
      expect(sendMailMock).not.toHaveBeenCalled();
      expect(log.mock.calls[0][0]).toContain("  https://x.test/a?token=1&b=2");
      log.mockRestore();
    });

    it("ignores EMAIL_MODE=console in production", async () => {
      process.env.EMAIL_MODE = "console";
      vi.stubEnv("NODE_ENV", "production");
      await sendViaSMTP({ to: "user@example.com", subject: "Hi", html: "<p>Hi</p>" });
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      vi.unstubAllEnvs();
    });

    it("skips the send entirely for a suppressed recipient", async () => {
      emailSuppressionFindUnique.mockResolvedValue({ email: "bounced@example.com" });
      await sendViaSMTP({ to: "bounced@example.com", subject: "Hi", html: "<p>Hi</p>" });
      expect(sendMailMock).not.toHaveBeenCalled();
    });

    it("sends both HTML and an auto-generated plain-text part", async () => {
      await sendViaSMTP({ to: "user@example.com", subject: "Verify", html: "<p>Click <a href='https://x.test'>here</a></p>" });
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      const call = sendMailMock.mock.calls[0][0];
      expect(call.html).toContain("<a href=");
      expect(call.text).toContain("here");
      expect(call.text).not.toContain("<p>");
    });

    it("passes through custom headers (e.g. List-Unsubscribe)", async () => {
      await sendViaSMTP({
        to: "a@example.com",
        subject: "s",
        html: "<p>h</p>",
        headers: { "List-Unsubscribe": "<https://x.test/unsub>" },
      });
      // Caller headers must win over the built-in mailto fallback, while the
      // deliverability headers stay in place.
      expect(sendMailMock.mock.calls[0][0].headers).toMatchObject({
        "List-Unsubscribe": "<https://x.test/unsub>",
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        "X-Auto-Response-Suppress": "OOF, AutoReply",
      });
      expect(sendMailMock.mock.calls[0][0].headers["Message-ID"]).toMatch(
        /@mail\.albizmedia\.com>$/
      );
    });

    it("pins the envelope sender to the From address so SPF/DKIM align", async () => {
      await sendViaSMTP({ to: "user@example.com", subject: "s", html: "<p>h</p>" });
      const call = sendMailMock.mock.calls[0][0];
      expect(call.from).toBe("Albiz <notifications@mail.albizmedia.com>");
      expect(call.envelope).toEqual({
        from: "notifications@mail.albizmedia.com",
        to: "user@example.com",
      });
    });

    it("uses every role's fallback address when only SMTP_FROM is set", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", templateKey: "welcome" });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz <notifications@mail.albizmedia.com>");
    });

    it("applies the default Reply-To, and lets a caller override it", async () => {
      process.env.SMTP_REPLY_TO = "support@albizmedia.com";
      resetMailConfig();
      resetTransport();

      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" });
      expect(sendMailMock.mock.calls[0][0].replyTo).toBe("support@albizmedia.com");

      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", replyTo: "someone@else.test" });
      expect(sendMailMock.mock.calls[1][0].replyTo).toBe("someone@else.test");
    });

    it("re-throws SMTP failures so the caller can queue a retry", async () => {
      sendMailMock.mockRejectedValue(
        Object.assign(new Error("rejected"), { code: "EENVELOPE", responseCode: 550, response: "550 From not allowed" })
      );
      await expect(
        sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" })
      ).rejects.toThrow("rejected");
    });
  });

  describe("sender identities", () => {
    beforeEach(() => {
      process.env.SMTP_FROM = "no-reply@albizmedia.com";
      process.env.SMTP_FROM_SYSTEM = "no-reply@albizmedia.com";
      process.env.SMTP_FROM_BRAND = "hello@albizmedia.com";
      process.env.SMTP_FROM_SUPPORT = "support@albizmedia.com";
      process.env.SMTP_FROM_NAME_SUPPORT = "Albiz Media Support";
      process.env.SMTP_ALLOWED_SENDERS =
        "hello@albizmedia.com,no-reply@albizmedia.com,support@albizmedia.com";
      resetMailConfig();
      resetTransport();
    });

    it("sends verification mail from the system address", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", templateKey: "verify-email" });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz <no-reply@albizmedia.com>");
    });

    it("sends welcome mail from the brand address", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", templateKey: "welcome" });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz <hello@albizmedia.com>");
    });

    it("sends broadcasts from the brand address even without a templateKey", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", stream: "broadcast" });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz <hello@albizmedia.com>");
    });

    it("sends invites and editorial decisions from the support address", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", templateKey: "invite" });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz Media Support <support@albizmedia.com>");

      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>", templateKey: "editorial-approved" });
      expect(sendMailMock.mock.calls[1][0].from).toBe("Albiz Media Support <support@albizmedia.com>");
    });

    it("honours an explicit sender override", async () => {
      await sendViaSMTP({
        to: "a@example.com",
        subject: "s",
        html: "<p>h</p>",
        templateKey: "verify-email",
        sender: "support",
      });
      expect(sendMailMock.mock.calls[0][0].from).toBe("Albiz Media Support <support@albizmedia.com>");
    });
  });

  describe("transport options", () => {
    it("requires STARTTLS and pools connections when configured for port 587", async () => {
      process.env.SMTP_PORT = "587";
      process.env.SMTP_SECURE = "false";
      process.env.SMTP_REQUIRE_TLS = "true";
      process.env.SMTP_POOL = "true";
      process.env.SMTP_MAX_CONNECTIONS = "3";
      resetMailConfig();
      resetTransport();

      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" });

      expect(createTransportMock).toHaveBeenCalledWith(
        expect.objectContaining({
          host: "smtp.gmail.com",
          port: 587,
          secure: false,
          requireTLS: true,
          pool: true,
          maxConnections: 3,
          auth: { user: "test@gmail.com", pass: "test-pass" },
        })
      );
    });

    it("leaves STARTTLS and pooling off when the env says nothing about them", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" });

      const opts = createTransportMock.mock.calls[0][0];
      expect(opts).toMatchObject({ port: 465, secure: true, requireTLS: false });
      // Unpooled transports are built without any pool keys at all, so a
      // relay that dislikes persistent connections sees exactly what it did
      // before this change.
      expect(opts.pool).toBeUndefined();
      expect(opts.maxConnections).toBeUndefined();
    });

    it("reuses one transporter across sends", async () => {
      await sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" });
      await sendViaSMTP({ to: "b@example.com", subject: "s", html: "<p>h</p>" });
      expect(createTransportMock).toHaveBeenCalledTimes(1);
      expect(sendMailMock).toHaveBeenCalledTimes(2);
    });

    it("surfaces a misconfigured environment as a thrown error, not a silent send", async () => {
      delete process.env.SMTP_HOST;
      resetMailConfig();
      resetTransport();

      await expect(
        sendViaSMTP({ to: "a@example.com", subject: "s", html: "<p>h</p>" })
      ).rejects.toThrow(/SMTP_HOST is not set/);
      expect(sendMailMock).not.toHaveBeenCalled();
    });
  });

  describe("sendEmail (transactional wrapper)", () => {
    it("logs, sends immediately, and marks the EmailLog row sent on success", async () => {
      emailLogCreate.mockResolvedValue({ id: "log-1" });

      await sendEmail({ to: "user@example.com", subject: "Verify", html: "<p>hi</p>", templateKey: "verify-email" });

      expect(emailLogCreate).toHaveBeenCalledWith({
        data: { to: "user@example.com", subject: "Verify", templateKey: "verify-email", status: "queued" },
        select: { id: true },
      });
      expect(sendMailMock).toHaveBeenCalledTimes(1);
      expect(emailLogUpdate).toHaveBeenCalledWith({
        where: { id: "log-1" },
        data: expect.objectContaining({ status: "sent" }),
      });
      expect(enqueueMock).not.toHaveBeenCalled();
    });

    it("falls back to the retry queue (not a thrown error) when the immediate send fails", async () => {
      emailLogCreate.mockResolvedValue({ id: "log-2" });
      sendMailMock.mockRejectedValue(new Error("SMTP connection refused"));

      await expect(
        sendEmail({ to: "user@example.com", subject: "Verify", html: "<p>hi</p>", templateKey: "verify-email" })
      ).resolves.toBeUndefined();

      expect(enqueueMock).toHaveBeenCalledWith(
        "send-email",
        expect.objectContaining({ to: "user@example.com", templateKey: "verify-email", logId: "log-2" })
      );
      expect(emailLogUpdate).not.toHaveBeenCalled();
    });

    it("re-throws when even the EmailLog write failed (nothing to retry against)", async () => {
      emailLogCreate.mockRejectedValue(new Error("db down"));
      sendMailMock.mockRejectedValue(new Error("SMTP connection refused"));

      await expect(
        sendEmail({ to: "user@example.com", subject: "Verify", html: "<p>hi</p>", templateKey: "verify-email" })
      ).rejects.toThrow("SMTP connection refused");
      expect(enqueueMock).not.toHaveBeenCalled();
    });
  });
});
