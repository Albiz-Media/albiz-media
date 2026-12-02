import { describe, it, expect } from "vitest";
import { resolveSenderRole } from "@/lib/mail/senders";

describe("sender routing", () => {
  it("sends security and automated mail as the system identity", () => {
    for (const key of [
      "verify-email",
      "reset-password",
      "2fa-code",
      "article-published",
      "scheduled-alert",
      "new-post",
      "new-story",
      "story-like",
      "new-follow",
      "new-like",
      "new-comment",
      "mention",
    ]) {
      expect(resolveSenderRole({ templateKey: key })).toBe("system");
    }
  });

  it("sends welcome mail and campaigns as the brand identity", () => {
    expect(resolveSenderRole({ templateKey: "welcome" })).toBe("brand");
    expect(resolveSenderRole({ templateKey: "circle-update" })).toBe("brand");
    expect(resolveSenderRole({ stream: "broadcast" })).toBe("brand");
  });

  it("sends mail a human decided as the support identity", () => {
    expect(resolveSenderRole({ templateKey: "invite" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "editor-assignment" })).toBe("support");
  });

  it("routes runtime-built keys by prefix", () => {
    expect(resolveSenderRole({ templateKey: "circle-upgrade-request" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "circle-upgrade-approved" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "circle-upgrade-rejected" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "editorial-revision_requested" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "editorial-published" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "short-rejected" })).toBe("support");
    expect(resolveSenderRole({ templateKey: "short-published" })).toBe("support");
  });

  it("falls back to system for an unmapped template so a new email always sends", () => {
    expect(resolveSenderRole({ templateKey: "some-future-template" })).toBe("system");
    expect(resolveSenderRole({})).toBe("system");
  });

  it("prefers an explicit templateKey over the stream", () => {
    expect(resolveSenderRole({ templateKey: "verify-email", stream: "broadcast" })).toBe("system");
  });

  it("ignores case and surrounding whitespace", () => {
    expect(resolveSenderRole({ templateKey: " Verify-Email " })).toBe("system");
  });
});
