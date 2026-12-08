import { describe, it, expect } from "vitest";
import { looksLikeHtml, sanitizeHtml, highlightHashtags } from "./html-sanitize";

// looksLikeHtml() is what fixed the Post-translation regression: Post.content
// is plain text from the compose textarea unless a post was later edited
// through the contenteditable rich-text editor. Content was previously
// always treated as HTML, so plain-text characters like "<3" or a bare "&"
// were sent to Azure with textType=html and could get mangled/rejected.

describe("looksLikeHtml", () => {
  it("returns false for empty/falsy input", () => {
    expect(looksLikeHtml("")).toBe(false);
  });

  it("returns false for plain text with no markup", () => {
    expect(looksLikeHtml("just a normal post with no markup at all")).toBe(false);
  });

  it("returns false for plain text containing '<3', '&', hashtags, mentions, and emoji — the exact regression case", () => {
    const text = "Loving the new roadmap update <3 great work by R&D team!\nExcited for whats next #ProductLaunch @albizmedia 🎉";
    expect(looksLikeHtml(text)).toBe(false);
  });

  it("returns true for a single allowlisted tag", () => {
    expect(looksLikeHtml("<p>hello</p>")).toBe(true);
    expect(looksLikeHtml("plain text with a <b>bold</b> word")).toBe(true);
    expect(looksLikeHtml('<a href="https://example.com">link</a>')).toBe(true);
    expect(looksLikeHtml("<ul><li>item one</li><li>item two</li></ul>")).toBe(true);
  });

  it("returns false for a tag-like sequence that isn't a real allowlisted tag (no false positive on stray '<')", () => {
    expect(looksLikeHtml("5 < 10 and 20 > 15")).toBe(false);
    expect(looksLikeHtml("<random>not a real tag</random>")).toBe(false);
  });
});

/** Every "<" must be a plain allowed tag, or one that cannot start a tag. */
function expectSafe(output: string) {
  // highlightHashtags() adds exactly this opening tag
  output = output.split('<span style="color:#F44444;font-weight:500">').join("<span>");
  const rest = output.replace(
    /<\/?(?:p|br|b|i|strong|em|u|s|del|ul|ol|li|a|blockquote|pre|code|h[1-4]|span|div)(?: (?:href|title|rel|target|class)(?:="[^"<>]*")?)*>/g,
    "",
  );
  expect(rest).not.toMatch(/<(?![\s\d=-])/);
}

describe("sanitizeHtml: attacks", () => {
  it.each([
    "<img src=x onerror=alert(1)",
    "<p>hi</p><img src=x onerror=alert(1) ",
    "<<b></b>img src=x onerror=alert(1)>",
    "<<x>img src=x onerror=alert(1)>",
    "<scr<script></script>ipt>alert(1)</script>",
    "<script>alert(1)</script>",
    "<script>alert(1)",
    "<svg/onload=alert(1)>",
    '<p title=">" onclick="alert(1)">x</p>',
    '<a href="javascript:alert(1)">x</a>',
    '<a href="&#106;avascript:alert(1)">x</a>',
    '<a href="https://a.com" onmouseover=alert(1)>x</a>',
    "<!--<img src=x onerror=alert(1)>",
    "<iframe src=//evil",
    "text ends with <",
  ])("neutralises %s", input => {
    const output = sanitizeHtml(input);
    expectSafe(output);
    expectSafe(highlightHashtags(output + " #tag> #more"));
    expectSafe(output + "img src=x onerror=alert(1)>"); // paragraphs get joined
    expect(output).not.toMatch(/<[^>]*\son\w+\s*=|href="\s*(javascript|&#)/i);
  });

  it("stays safe on random fragments", () => {
    const parts = ["<", ">", "/", "!", "-", "=", '"', "'", " ", "a", "p", "img", "script", "onerror", "href", "#x", "<!--", "-->", "<b>", "</p>"];
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (let n = 0; n < 5000; n++) {
      const input = Array.from({ length: 1 + (next() % 14) }, () => parts[next() % parts.length]).join("");
      const output = sanitizeHtml(input);
      expectSafe(output);
      expectSafe(highlightHashtags(output));
    }
  });
});

describe("sanitizeHtml: normal content is kept", () => {
  it.each([
    "<p>Hello <strong>bold</strong> and <em>italic</em></p>",
    "<h2>Title</h2><ul><li><p>one</p></li></ul><blockquote><p>q</p></blockquote>",
    '<p><a target="_blank" rel="noopener noreferrer" href="https://example.com/a?b=1&amp;c=2#top">link</a></p>',
    '<pre><code class="language-js">a &lt; b</code></pre>',
    "I <3 this, 5 < 10 and 20 > 15, R&D \"quoted\" it's fine #launch @albiz 🎉\nnew line",
    "turn on = off, and data: is just a word",
  ])("leaves %s unchanged", input => {
    expect(sanitizeHtml(input)).toBe(input);
  });

  it("removes what it removed before", () => {
    expect(sanitizeHtml('<p style="x" onclick="y">a<br /><img src="a.png"><!-- note --></p>')).toBe("<p>a<br></p>");
    expect(sanitizeHtml('<a href="https://x.dev" target="_blank">x</a>')).toBe(
      '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">x</a>',
    );
  });
});

describe("highlightHashtags", () => {
  const span = (tag: string) => `<span style="color:#F44444;font-weight:500">#${tag}</span>`;

  it("colours hashtags in text", () => {
    expect(highlightHashtags("<p>go #launch</p>")).toBe(`<p>go ${span("launch")}</p>`);
    expect(highlightHashtags("<#a")).toBe(`<${span("a")}`);
  });

  it("leaves links and character codes alone", () => {
    const html = '<a href="https://x.dev/#top">it&#39;s</a>';
    expect(highlightHashtags(html)).toBe(html);
  });
});
