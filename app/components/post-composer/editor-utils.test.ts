import { describe, expect, it } from "vitest";
import { editedAgo, listShortcut, looksLikeUrl, safeHref, tokenBeforeCaret, tokenSpans } from "./editor-utils";

describe("post editor helpers", () => {
  it("list shortcuts at the start of a line", () => {
    expect(listShortcut("-")).toBe("insertUnorderedList");
    expect(listShortcut("*")).toBe("insertUnorderedList");
    expect(listShortcut("1.")).toBe("insertOrderedList");
    expect(listShortcut("a -")).toBeNull();
    expect(listShortcut("2.")).toBeNull();
  });

  it("finds the @name or #tag being typed", () => {
    expect(tokenBeforeCaret("Thanks @nin")).toEqual({ kind: "mention", query: "nin", length: 4 });
    expect(tokenBeforeCaret("#")).toEqual({ kind: "tag", query: "", length: 1 });
    expect(tokenBeforeCaret("Big #fin")).toEqual({ kind: "tag", query: "fin", length: 4 });
    expect(tokenBeforeCaret("mail me at a@b")).toBeNull();
    expect(tokenBeforeCaret("#fintech ")).toBeNull();
  });

  it("colours whole @names and #tags, not a sentence's full stop", () => {
    const text = "Thanks @ninabatch1. See #fintech and email a@b.com #";
    const words = tokenSpans(text).map(([a, b]) => text.slice(a, b));
    expect(words).toEqual(["@ninabatch1", "#fintech"]);
  });

  it("links: only web and mail addresses", () => {
    expect(safeHref("albizmedia.com/q4")).toBe("https://albizmedia.com/q4");
    expect(safeHref("https://x.com/a?b=1")).toBe("https://x.com/a?b=1");
    expect(safeHref("mailto:hi@albiz.com")).toBe("mailto:hi@albiz.com");
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("data:text/html,hi")).toBeNull();
    expect(safeHref("hello")).toBeNull();
    expect(looksLikeUrl("https://albizmedia.com")).toBe(true);
    expect(looksLikeUrl("www.albizmedia.com")).toBe(true);
    expect(looksLikeUrl("see https://albizmedia.com")).toBe(false);
  });

  it("edited time in plain words", () => {
    const now = Date.parse("2026-12-19T12:00:00Z");
    expect(editedAgo("2026-12-19T11:59:40Z", now)).toBe("just now");
    expect(editedAgo("2026-12-19T11:40:00Z", now)).toBe("20 min ago");
    expect(editedAgo("2026-12-19T10:00:00Z", now)).toBe("2 h ago");
    expect(editedAgo("2026-12-18T09:00:00Z", now)).toBe("yesterday");
  });
});
