import { describe, expect, it } from "vitest";
import { articleBlocks, htmlToText, readMinutes } from "./article-blocks";

describe("articleBlocks", () => {
  it("drops pasted styling: the real test article reads as a normal paragraph", () => {
    const blocks = articleBlocks([
      '<p><span style="font-family: monospace; font-size: 11.7px">Digital payments are growing quickly in the UAE. This is a test article for the review process.</span></p>',
    ]);
    expect(blocks).toEqual([
      { type: "paragraph", spans: [{ text: "Digital payments are growing quickly in the UAE. This is a test article for the review process." }] },
    ]);
  });

  it("keeps bold, italic, underline, code and safe links", () => {
    const [block] = articleBlocks(['<p>Read <strong>this</strong>, <em>then</em> <u>that</u> <code>x</code> <a href="https://albizmedia.com/a">here</a>.</p>']);
    expect(block).toEqual({
      type: "paragraph",
      spans: [
        { text: "Read " },
        { text: "this", bold: true },
        { text: ", " },
        { text: "then", italic: true },
        { text: " " },
        { text: "that", underline: true },
        { text: " " },
        { text: "x", code: true },
        { text: " " },
        { text: "here", link: "https://albizmedia.com/a" },
        { text: "." },
      ],
    });
  });

  it("bold and italic written as styles still count", () => {
    const [block] = articleBlocks(['<p><span style="font-weight: 700">Big</span> <span style="font-style:italic">slanted</span></p>']);
    expect(block).toEqual({ type: "paragraph", spans: [{ text: "Big", bold: true }, { text: " " }, { text: "slanted", italic: true }] });
  });

  it("never keeps a script link or a script", () => {
    const blocks = articleBlocks(['<p><a href="javascript:alert(1)">click</a><script>alert(1)</script></p>']);
    expect(blocks).toEqual([{ type: "paragraph", spans: [{ text: "click" }] }]);
  });

  it("reads headings, quotes, lists and dividers", () => {
    const blocks = articleBlocks([
      "<h1>Title</h1><h3>Smaller</h3><blockquote>Said once</blockquote><hr><ol><li>One</li><li>Two<ul><li>Two a</li></ul></li></ol>",
    ]);
    expect(blocks).toEqual([
      { type: "heading", level: 2, spans: [{ text: "Title" }] },
      { type: "heading", level: 3, spans: [{ text: "Smaller" }] },
      { type: "quote", spans: [{ text: "Said once" }] },
      { type: "divider" },
      { type: "list", ordered: true, items: [[{ text: "One" }], [{ text: "Two" }], [{ text: "Two a" }]] },
    ]);
  });

  it("turns pictures and videos into their own blocks, with captions; only https", () => {
    const blocks = articleBlocks([
      '<figure><img src="https://x.blob.core.windows.net/media/a.jpg?sig=1" alt="Dubai"><figcaption>The skyline</figcaption></figure>',
      '<p>Before <img src="https://x.test/b.png"> after</p>',
      '<img src="http://insecure.test/c.png">',
      '<video src="https://x.test/v.mp4"></video><iframe src="https://www.youtube.com/embed/abc"></iframe>',
    ]);
    expect(blocks).toEqual([
      { type: "image", url: "https://x.blob.core.windows.net/media/a.jpg?sig=1", caption: "The skyline", alt: "Dubai" },
      // A picture inside text stays where the author put it.
      { type: "paragraph", spans: [{ text: "Before" }] },
      { type: "image", url: "https://x.test/b.png", caption: null, alt: null },
      { type: "paragraph", spans: [{ text: "after" }] },
      { type: "video", url: "https://x.test/v.mp4", caption: null },
      { type: "embed", url: "https://www.youtube.com/embed/abc" },
    ]);
  });

  it("keeps line breaks and drops empty paragraphs", () => {
    expect(articleBlocks(["<p>Line one<br>Line two</p><p>   </p><p><br></p>"])).toEqual([
      { type: "paragraph", spans: [{ text: "Line one\nLine two" }] },
    ]);
  });

  it("text outside any tag and nested containers still become paragraphs", () => {
    expect(articleBlocks(["Plain words", "<div><div><p>Deep</p></div></div>"])).toEqual([
      { type: "paragraph", spans: [{ text: "Plain words" }] },
      { type: "paragraph", spans: [{ text: "Deep" }] },
    ]);
  });

  it("decodes entities", () => {
    expect(articleBlocks(["<p>Tom &amp; Jerry&nbsp;&mdash; &lt;3</p>"])).toEqual([{ type: "paragraph", spans: [{ text: "Tom & Jerry — <3" }] }]);
  });
});

describe("htmlToText and readMinutes", () => {
  it("gives the plain text of a Circle post", () => {
    expect(htmlToText("<span>#technology ##Hello from my first Circle post</span>")).toBe("#technology ##Hello from my first Circle post");
    expect(htmlToText(null)).toBe("");
  });

  it("counts reading time at 220 words a minute, never less than one", () => {
    expect(readMinutes(articleBlocks(["<p>Short.</p>"]))).toBe(1);
    const long = `<p>${"word ".repeat(1100)}</p>`;
    expect(readMinutes(articleBlocks([long]))).toBe(5);
  });
});
