/**
 * Plain helpers for the post editor (a contentEditable). Kept free of React so they can be
 * tested on their own.
 */

export const MAX_POST_CHARS = 1000;
/** The ring appears from here, like X. */
export const RING_FROM = 800;
export const MAX_POST_MEDIA = 10;
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

/** Tags kept when text is pasted in; everything else keeps only its text. */
const KEEP: Record<string, string> = { B: "b", STRONG: "b", I: "i", EM: "i", UL: "ul", OL: "ol", LI: "li", A: "a", BR: "br" };
const BLOCK = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "TR", "SECTION", "ARTICLE"]);

export function safeHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "mailto:") return null;
    if ((url.protocol === "http:" || url.protocol === "https:") && !url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** A single web address (what a paste over selected text turns into a link). */
export function looksLikeUrl(text: string): boolean {
  const t = text.trim();
  return /^(https?:\/\/|www\.)\S+$/i.test(t) && safeHref(t) !== null;
}

function escapeText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Cleans HTML pasted from another site or app: bold, italic, lists, links and line breaks stay;
 * fonts, colours, sizes, classes, images and scripts go. Paragraphs become line breaks.
 */
export function cleanPastedHtml(html: string): string {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out.push(escapeText((node.textContent ?? "").replace(/\s+/g, " ")));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as Element;
    const tag = el.tagName;
    if (tag === "SCRIPT" || tag === "STYLE" || tag === "TEMPLATE" || tag === "IMG" || tag === "SVG" || tag === "IFRAME") return;
    const keep = KEEP[tag];
    if (keep === "br") { out.push("<br>"); return; }
    if (keep === "a") {
      const href = safeHref(el.getAttribute("href") ?? "");
      if (href) {
        out.push(`<a href="${href.replace(/"/g, "&quot;")}" rel="noopener noreferrer" target="_blank">`);
        el.childNodes.forEach(walk);
        out.push("</a>");
        return;
      }
    } else if (keep) {
      out.push(`<${keep}>`);
      el.childNodes.forEach(walk);
      out.push(`</${keep}>`);
      return;
    }
    el.childNodes.forEach(walk);
    if (BLOCK.has(tag)) out.push("<br>");
  };
  parsed.body.childNodes.forEach(walk);
  return out.join("").replace(/(<br>\s*){3,}/g, "<br><br>").replace(/^(<br>)+|(<br>)+$/g, "");
}

/** Typing one of these at the start of a line, then a space, starts a list (like Notion or Slack). */
export function listShortcut(lineBeforeCaret: string): "insertUnorderedList" | "insertOrderedList" | null {
  if (lineBeforeCaret === "-" || lineBeforeCaret === "*" || lineBeforeCaret === "•") return "insertUnorderedList";
  if (lineBeforeCaret === "1." || lineBeforeCaret === "1)") return "insertOrderedList";
  return null;
}

/** The @name or #tag being typed right before the caret, if any. */
export function tokenBeforeCaret(textBeforeCaret: string): { kind: "mention" | "tag"; query: string; length: number } | null {
  const m = /(?:^|[\s(])([@#])([\p{L}\p{N}_.-]{0,40})$/u.exec(textBeforeCaret);
  if (!m) return null;
  return { kind: m[1] === "@" ? "mention" : "tag", query: m[2], length: m[2].length + 1 };
}

/** Where @names and #tags sit in a piece of text (start, end), for colouring them. */
export function tokenSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const re = /(^|[\s(])([@#][\p{L}\p{N}_][\p{L}\p{N}_.-]*)/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let token = m[2];
    // A trailing full stop or dash ends the sentence, not the name.
    while (/[.-]$/.test(token)) token = token.slice(0, -1);
    const start = m.index + m[1].length;
    spans.push([start, start + token.length]);
  }
  return spans;
}

/** Hashtags in a post's HTML, lower-case and once each (what the server stores as tags). */
export function hashtagsOf(html: string): string[] {
  const div = document.createElement("div");
  div.innerHTML = html;
  const text = div.textContent ?? "";
  return [...new Set((text.match(/#([\p{L}\p{N}_]+)/gu) ?? []).map((t) => t.slice(1).toLowerCase()))];
}

export function plainOf(html: string | null | undefined): string {
  if (!html) return "";
  const div = document.createElement("div");
  div.innerHTML = html;
  return (div.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** "just now", "5 min ago", "2 h ago", "yesterday", "Dec 12". */
export function editedAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const min = Math.round((now - t) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  if (h < 48) return "yesterday";
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/");
}

export function isVideoUrl(url: string): boolean {
  return /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i.test(url);
}
