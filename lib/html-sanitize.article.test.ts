import { describe, it, expect, vi } from "vitest";
import { sanitizeHtml, sanitizeArticleHtml as clean } from "./html-sanitize";

describe("article content is kept", () => {
  it("keeps images and uploaded videos", () => {
    expect(clean('<img src="/uploads/posts/1/a.jpg" alt="x" style="width:100%;display:block;margin:1rem auto;">'))
      .toBe('<img src="/uploads/posts/1/a.jpg" alt="x" style="width: 100%; display: block; margin: 1rem auto" class="rounded-xl max-w-full my-4">');
    expect(clean('<video src="https://files.example.com/a.mp4" controls="true"></video>')).toContain('<video src="https://files.example.com/a.mp4"');
  });
  it("keeps a YouTube player and its wrapper", () => {
    const out = clean('<div data-youtube-video=""><iframe width="640" height="400" allowfullscreen="true" src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=3"></iframe></div>');
    expect(out).toContain("<div data-youtube-video>");
    expect(out).toContain('src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=3"');
    expect(out).toContain("</iframe></div>");
  });
  it("keeps alignment, fonts, sizes and dividers", () => {
    expect(clean('<p style="text-align: center">a</p><hr>')).toBe('<p style="text-align: center">a</p><hr>');
    expect(clean('<span style="font-family: &quot;Times New Roman&quot;, serif; font-size: 24px">a</span>'))
      .toBe('<span style="font-family: \'Times New Roman\', serif; font-size: 24px">a</span>');
  });
  it("gives the same result when saved again", () => {
    const once = clean('<p style="text-align: right">a</p><img src="/a.png"><a href="https://x.com">l</a><blockquote>q</blockquote>');
    expect(clean(once)).toBe(once);
  });
});

describe("harmful content is still removed", () => {
  it.each([
    '<img src="javascript:alert(1)">',
    '<img src="data:image/svg+xml,<svg onload=alert(1)>">',
    '<img src="//evil.example/a.png">',
    '<img src="/\\evil.example/a.png">',
    '<img src="&#106;avascript:alert(1)">',
    '<video src="javascript:alert(1)"></video>',
    '<iframe src="https://evil.example/embed/x"></iframe>',
    '<iframe src="https://www.youtube.com.evil.example/embed/x"></iframe>',
    '<iframe srcdoc="<script>alert(1)</script>"></iframe>',
    '<iframe src="https://evil.example"><img src=x onerror=alert(1)></iframe>',
    "<script>alert(1)</script>",
  ])("removes %s", input => {
    expect(clean(input)).not.toMatch(/javascript|evil|alert|<iframe|<script|onerror|data:/i);
  });
  it("drops event handlers and unknown attributes", () => {
    expect(clean('<img src="/a.png" onerror="alert(1)" id="x">')).toBe('<img src="/a.png" class="rounded-xl max-w-full my-4">');
  });
  it("drops styles that could cover or load things, and copied classes on media", () => {
    expect(clean('<p style="position:fixed;top:0;background:url(https://e.x/a);font-size:999999px">a</p>')).toBe("<p>a</p>");
    expect(clean('<a href="https://x.com" class="fixed inset-0">l</a>')).not.toContain("fixed");
    expect(clean('<span style="margin: -999px">a</span>')).toBe("<span>a</span>");
  });
});

describe("ordinary posts are unchanged", () => {
  it("still removes media and styles", () => {
    expect(sanitizeHtml('<img src="/a.png"><hr><iframe src="https://www.youtube.com/embed/x"></iframe><p style="text-align:center">a</p>')).toBe("<p>a</p>");
  });
});

vi.mock("@/lib/blob-storage", () => ({
  blobStorageService: {
    isAvailable: true,
    extractBlobName: (u: string) => new URL(u).pathname.split("/").slice(2).join("/"),
    resolveMediaUrl: (u: string) => u.split("?")[0] + "?fresh",
  },
}));

describe("uploaded media addresses", () => {
  it("renews post media but never other private files", async () => {
    const { refreshArticleMedia } = await import("./article-media");
    const base = "https://acct.blob.core.windows.net/box/users/7";
    const [out] = refreshArticleMedia([`<img src="${base}/posts/ab-1.jpg?old"><img src="${base}/messages/cd-2.jpg?old">`]);
    expect(out).toBe(`<img src="${base}/posts/ab-1.jpg?fresh"><img src="${base}/messages/cd-2.jpg?old">`);
  });
});
