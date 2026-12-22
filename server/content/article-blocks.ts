import { parseDocument } from "htmlparser2";

// Node types taken from the parser itself, so no second package is needed.
type ChildNode = ReturnType<typeof parseDocument>["children"][number];
type Element = Extract<ChildNode, { attribs: Record<string, string> }>;

/**
 * Article bodies are stored as rich-text HTML from the web editor, including whatever styling was
 * pasted into it (for example `font-family: monospace`, which is why some articles show in a
 * typewriter font on the website). The app does not render HTML: it gets clean blocks and draws them
 * natively in the Albiz type, so the reader's text-size setting applies and nothing pasted leaks in.
 *
 * Kept: paragraphs, headings, quotes, lists, images (with captions), videos and embeds, dividers,
 * and inside text bold, italic, underline, code and links. Dropped: every inline style, class,
 * font, colour and script. Links only keep http(s) and mailto addresses.
 */

export type Span = { text: string; bold?: true; italic?: true; underline?: true; code?: true; link?: string };

export type ArticleBlock =
  | { type: "paragraph"; spans: Span[] }
  | { type: "heading"; level: 2 | 3; spans: Span[] }
  | { type: "quote"; spans: Span[] }
  | { type: "list"; ordered: boolean; items: Span[][] }
  | { type: "image"; url: string; caption: string | null; alt: string | null }
  | { type: "video"; url: string; caption: string | null }
  | { type: "embed"; url: string }
  | { type: "divider" };

type Marks = Omit<Span, "text">;

const BLOCK_TAGS = new Set(["p", "div", "section", "article", "header", "footer", "main", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "figure", "figcaption", "img", "hr", "video", "iframe", "table", "pre", "aside"]);
const SKIP_TAGS = new Set(["script", "style", "noscript", "template", "svg", "button", "form", "input", "select", "textarea", "head", "meta", "link"]);

function safeLink(href: string | undefined): string | undefined {
  if (!href) return undefined;
  const value = href.trim();
  return /^(https?:\/\/|mailto:)/i.test(value) ? value : undefined;
}

function safeMedia(src: string | undefined): string | undefined {
  if (!src) return undefined;
  const value = src.trim();
  return /^https:\/\//i.test(value) ? value : undefined;
}

function isBlock(node: ChildNode): boolean {
  return node.type === "tag" && BLOCK_TAGS.has((node as Element).name);
}

function boldFromStyle(el: Element): boolean {
  const style = el.attribs?.style ?? "";
  return /font-weight\s*:\s*(bold|[6-9]00)/i.test(style);
}

function italicFromStyle(el: Element): boolean {
  return /font-style\s*:\s*italic/i.test(el.attribs?.style ?? "");
}

/** Inline content of [nodes] as spans with their marks. */
function collectSpans(nodes: ChildNode[], marks: Marks, out: Span[]): void {
  for (const node of nodes) {
    if (node.type === "text") {
      const text = node.data.replace(/\s+/g, " ");
      if (text) out.push({ text, ...marks });
    } else if (node.type === "tag") {
      const el = node as Element;
      const name = el.name;
      if (SKIP_TAGS.has(name)) continue;
      if (name === "br") {
        out.push({ text: "\n", ...marks });
        continue;
      }
      if (name === "img") continue; // images inside text become their own block elsewhere
      const next: Marks = { ...marks };
      if (name === "strong" || name === "b" || boldFromStyle(el)) next.bold = true;
      if (name === "em" || name === "i" || italicFromStyle(el)) next.italic = true;
      if (name === "u" || name === "ins") next.underline = true;
      if (name === "code" || name === "kbd") next.code = true;
      if (name === "a") {
        const link = safeLink(el.attribs?.href);
        if (link) next.link = link;
      }
      collectSpans(el.children, next, out);
    }
  }
}

/** Joins neighbours with the same marks and trims the edges. */
function tidy(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const span of spans) {
    const last = merged[merged.length - 1];
    const same =
      last && last.bold === span.bold && last.italic === span.italic && last.underline === span.underline && last.code === span.code && last.link === span.link;
    if (same) last.text += span.text;
    else merged.push({ ...span });
  }
  // Collapse spaces around line breaks and at the ends.
  for (const span of merged) span.text = span.text.replace(/ *\n */g, "\n");
  if (merged.length) {
    merged[0].text = merged[0].text.replace(/^[\s\n]+/, "");
    const end = merged[merged.length - 1];
    end.text = end.text.replace(/[\s\n]+$/, "");
  }
  return merged.filter((span) => span.text.length > 0);
}

function spansOf(nodes: ChildNode[]): Span[] {
  const out: Span[] = [];
  collectSpans(nodes, {}, out);
  return tidy(out);
}

function textOfSpans(spans: Span[]): string {
  return spans.map((s) => s.text).join("");
}

function findAll(nodes: ChildNode[], test: (el: Element) => boolean, out: Element[] = []): Element[] {
  for (const node of nodes) {
    if (node.type !== "tag") continue;
    const el = node as Element;
    if (test(el)) out.push(el);
    else findAll(el.children, test, out);
  }
  return out;
}

function descendants(nodes: ChildNode[], name: string, out: Element[] = []): Element[] {
  for (const node of nodes) {
    if (node.type !== "tag") continue;
    const el = node as Element;
    if (el.name === name) out.push(el);
    descendants(el.children, name, out);
  }
  return out;
}

function walk(nodes: ChildNode[], blocks: ArticleBlock[]): void {
  // Runs of inline content between blocks become one paragraph.
  let inline: ChildNode[] = [];
  const flush = () => {
    if (inline.length === 0) return;
    const spans = spansOf(inline);
    if (spans.length) blocks.push({ type: "paragraph", spans });
    // Pictures sitting inside a paragraph still show, after its text.
    for (const img of findAll(inline, (el) => el.name === "img")) pushImage(img, null, blocks);
    inline = [];
  };

  for (const node of nodes) {
    if (node.type === "tag" && SKIP_TAGS.has((node as Element).name)) continue;
    if (!isBlock(node)) {
      inline.push(node);
      continue;
    }
    flush();
    const el = node as Element;
    switch (el.name) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const spans = spansOf(el.children).map(({ bold: _bold, ...rest }) => rest as Span);
        if (spans.length) blocks.push({ type: "heading", level: el.name === "h1" || el.name === "h2" ? 2 : 3, spans });
        break;
      }
      case "blockquote": {
        const spans = spansOf(el.children);
        if (spans.length) blocks.push({ type: "quote", spans });
        break;
      }
      case "ul":
      case "ol": {
        // Nested lists are flattened into the same list (phones are narrow).
        const items = descendants(el.children, "li")
          .map((li) => spansOf(li.children.filter((c: ChildNode) => !(c.type === "tag" && ["ul", "ol"].includes((c as Element).name)))))
          .filter((spans) => spans.length > 0);
        if (items.length) blocks.push({ type: "list", ordered: el.name === "ol", items });
        break;
      }
      case "figure": {
        const caption = findAll(el.children, (c) => c.name === "figcaption")[0];
        const captionText = caption ? textOfSpans(spansOf(caption.children)) || null : null;
        const img = findAll(el.children, (c) => c.name === "img")[0];
        const video = findAll(el.children, (c) => c.name === "video" || c.name === "iframe")[0];
        if (img) pushImage(img, captionText, blocks);
        else if (video) pushVideo(video, captionText, blocks);
        break;
      }
      case "img":
        pushImage(el, null, blocks);
        break;
      case "video":
      case "iframe":
        pushVideo(el, null, blocks);
        break;
      case "hr":
        blocks.push({ type: "divider" });
        break;
      case "pre": {
        const text = textOfSpans(spansOf(el.children));
        if (text) blocks.push({ type: "paragraph", spans: [{ text, code: true }] });
        break;
      }
      case "figcaption":
      case "table":
        // A table cannot be read well on a phone; its text still shows.
        walk(el.children, blocks);
        break;
      default:
        // p, div, section, li outside a list…: its own content, which may hold more blocks.
        if (el.children.some(isBlock)) walk(el.children, blocks);
        else {
          inline = [...el.children];
          flush();
        }
    }
  }
  flush();
}

function pushImage(el: Element, caption: string | null, blocks: ArticleBlock[]): void {
  const url = safeMedia(el.attribs?.src);
  if (!url) return;
  const alt = el.attribs?.alt?.trim() || null;
  blocks.push({ type: "image", url, caption, alt });
}

function pushVideo(el: Element, caption: string | null, blocks: ArticleBlock[]): void {
  const src = el.attribs?.src ?? findAll(el.children, (c) => c.name === "source")[0]?.attribs?.src;
  const url = safeMedia(src);
  if (!url) return;
  if (el.name === "iframe") blocks.push({ type: "embed", url });
  else blocks.push({ type: "video", url, caption });
}

/** Clean blocks for an article stored as HTML paragraphs. */
export function articleBlocks(paragraphs: string[]): ArticleBlock[] {
  const blocks: ArticleBlock[] = [];
  for (const html of paragraphs) {
    if (!html) continue;
    walk(parseDocument(html, { decodeEntities: true }).children, blocks);
  }
  return blocks;
}

/** Plain text of some HTML (a Circle post, a summary): no tags, entities decoded, spaces tidied. */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const blocks = articleBlocks([html]);
  return blocks
    .map((block) => {
      switch (block.type) {
        case "paragraph":
        case "heading":
        case "quote":
          return textOfSpans(block.spans);
        case "list":
          return block.items.map(textOfSpans).join("\n");
        default:
          return "";
      }
    })
    .filter(Boolean)
    .join("\n")
    .trim();
}

/** Minutes to read [blocks] at 220 words a minute, at least 1. */
export function readMinutes(blocks: ArticleBlock[]): number {
  const words = blocks
    .map((block) => ("spans" in block ? textOfSpans(block.spans) : "items" in block ? block.items.map(textOfSpans).join(" ") : ""))
    .join(" ")
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}
