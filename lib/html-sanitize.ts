/**
 * Whitelist-based HTML sanitizer for Circle post content.
 *
 * Allows safe formatting tags while stripping all executable code vectors:
 * script/style blocks, event handlers, javascript: / data: URIs, and
 * any tag not on the explicit allowlist.
 *
 * To upgrade: replace this file with `sanitize-html` or `isomorphic-dompurify`.
 */

const ALLOWED_TAGS = new Set([
  "p", "br", "b", "i", "strong", "em", "u", "s", "del",
  "ul", "ol", "li", "a", "blockquote", "pre", "code",
  "h1", "h2", "h3", "h4", "span", "div",
]);

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "title", "rel", "target"],
  span: ["class"],
  div: ["class"],
  p: ["class"],
  code: ["class"],
  pre: ["class"],
};

// ── Article bodies ──────────────────────────────────────────────────────────
// The article editor also produces media and a little styling. These rules apply
// only through sanitizeArticleHtml(); posts keep the stricter list above.

const ARTICLE_TAGS = new Set([...ALLOWED_TAGS, "img", "video", "iframe", "hr"]);

const ARTICLE_ATTRS: Record<string, string[]> = {
  ...ALLOWED_ATTRS,
  p: ["class", "style"],
  h1: ["style"],
  h2: ["style"],
  h3: ["style"],
  h4: ["style"],
  span: ["class", "style"],
  div: ["class", "data-youtube-video", "data-google-search", "data-title", "data-image"],
  img: ["src", "alt", "title", "style"],
  video: ["src", "controls", "style"],
  iframe: ["src", "width", "height", "allowfullscreen"],
};

// Classes are written by us, never copied, so content cannot restyle the page
const ARTICLE_CLASSES: Record<string, string> = {
  a: "text-accent underline cursor-pointer",
  blockquote: "border-l-4 border-border pl-4 italic text-muted",
  img: "rounded-xl max-w-full my-4",
  video: "rounded-xl w-full my-4 max-h-[480px] bg-foreground",
  iframe: "rounded-xl overflow-hidden my-4 w-full aspect-video",
};

// A web address, or a file on this site. Not "//host", "data:" or "javascript:"
const SAFE_SRC = /^(?:https?:\/\/|\/(?![\/\\]))[^\\]*$/i;
const YOUTUBE_EMBED = /^https:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/[\w-]+(?:\?[\w=&;%.-]*)?$/;

const LENGTH = /^(?:auto|\d{1,4}(?:\.\d+)?(?:px|rem|em|%)?)$/;
const STYLE_RULES: Record<string, (value: string) => boolean> = {
  "text-align": v => /^(?:left|center|right|justify)$/.test(v),
  "font-family": v => /^[\w ,'-]{1,120}$/.test(v),
  "font-size": v => /^\d{1,2}(?:\.\d+)?(?:px|pt|em|rem)$/.test(v),
  width: v => LENGTH.test(v),
  display: v => v === "block",
  margin: v => v.split(/\s+/).length <= 4 && v.split(/\s+/).every(part => LENGTH.test(part)),
};

/** Keeps only the listed style properties, with plain values. */
function safeStyle(style: string): string {
  return style
    .replace(/&quot;|&#34;|&#39;|&apos;|"/g, "'")
    .split(";")
    .flatMap(declaration => {
      const colon = declaration.indexOf(":");
      const property = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).trim();
      return colon > 0 && Object.hasOwn(STYLE_RULES, property) && STYLE_RULES[property](value)
        ? [`${property}: ${value}`]
        : [];
    })
    .join("; ");
}

// Only allow http/https/mailto links in href
const SAFE_HREF = /^(?:https?|mailto):/i;

// Elements removed together with everything inside them
const DROPPED_BLOCKS = /<(script|style|template|noscript|iframe|object|embed|applet|form|svg)\b[^>]*>[\s\S]*?<\/\1>/gi;
// For articles, frames are judged one at a time so a YouTube player can stay
const DROPPED_ARTICLE_BLOCKS = /<(script|style|template|noscript|object|embed|applet|form|svg)\b[^>]*>[\s\S]*?<\/\1>/gi;

// A COMPLETE tag at a given position; quoted values may contain ">"
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])((?:[^<>"']|"[^"]*"|'[^']*')*)>/y;
// Comments and declarations, which a browser never displays
const HIDDEN = /<!--[\s\S]*?-->|<[!?][^<>]*>/y;
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;
// After "<", these can never start a tag, so "<3" or "< 10" stay as typed
const HARMLESS_AFTER_LT = /[\s\d=-]/;

const escapeAttribute = (value: string) =>
  value.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Writes an allowed tag from scratch, keeping only allowed attributes. */
function buildTag(closing: boolean, tag: string, attrStr: string, article = false): string {
  if (!(article ? ARTICLE_TAGS : ALLOWED_TAGS).has(tag)) return ""; // drop the tag, keep its text
  if (closing) return `</${tag}>`;

  const allowed = (article ? ARTICLE_ATTRS : ALLOWED_ATTRS)[tag] ?? [];
  const parsed = Array.from(attrStr.matchAll(ATTRIBUTE), m => ({
    name: m[1].toLowerCase(),
    value: m[2] ?? m[3] ?? m[4] ?? "",
  }));
  const hasRel = parsed.some(a => a.name === "rel");

  const attrs: string[] = [];
  for (const { name, value } of parsed) {
    if (!allowed.includes(name)) continue;
    if (name === "href" && !SAFE_HREF.test(value.trim())) continue;
    if (name === "src" && !(tag === "iframe" ? YOUTUBE_EMBED : SAFE_SRC).test(value.trim())) continue;
    if (name === "style") {
      const style = safeStyle(value);
      if (style) attrs.push(`style="${style}"`);
      continue;
    }
    attrs.push(value ? `${name}="${escapeAttribute(value)}"` : name);
    // Links that open a new tab must not give that tab access to this one
    if (name === "target" && value === "_blank" && !hasRel) attrs.push(`rel="noopener noreferrer"`);
  }
  // Media with no acceptable source is left out altogether
  if (article && (tag === "img" || tag === "video" || tag === "iframe") && !attrs.some(a => a.startsWith("src="))) return "";
  if (article && Object.hasOwn(ARTICLE_CLASSES, tag)) attrs.push(`class="${ARTICLE_CLASSES[tag]}"`);
  return attrs.length > 0 ? `<${tag} ${attrs.join(" ")}>` : `<${tag}>`;
}

/**
 * Sanitize an HTML string, removing all XSS vectors while preserving
 * safe rich-text formatting produced by editors like Tiptap.
 *
 * The input is never passed through as markup. Every "<" in the output is
 * either a tag written by buildTag() or one that cannot start a tag; anything
 * else, including an unfinished tag, is turned into visible text.
 */
export function sanitizeHtml(html: string): string {
  return sanitize(html, false);
}

/**
 * Same protection for article bodies, which may also hold images, videos,
 * YouTube players, dividers, alignment and fonts.
 */
export function sanitizeArticleHtml(html: string): string {
  return sanitize(html, true);
}

function sanitize(html: string, article: boolean): string {
  if (!html || typeof html !== "string") return "";

  const input = html.replace(article ? DROPPED_ARTICLE_BLOCKS : DROPPED_BLOCKS, "");
  let output = "";
  let position = 0;

  while (position < input.length) {
    const start = input.indexOf("<", position);
    if (start === -1) return output + input.slice(position);
    output += input.slice(position, start);

    TAG.lastIndex = start;
    const tag = TAG.exec(input);
    if (tag) {
      const closing = tag[1] === "/";
      const name = tag[2].toLowerCase();
      position = TAG.lastIndex;
      if (article && name === "iframe") {
        if (closing) continue;
        // Nothing between the frame's tags is kept
        const player = buildTag(false, name, tag[3], true);
        if (player) output += `${player}</iframe>`;
        const end = input.slice(position).search(/<\/iframe\s*>/i);
        if (end >= 0) position = input.indexOf(">", position + end) + 1;
        continue;
      }
      output += buildTag(closing, name, tag[3], article);
      continue;
    }

    HIDDEN.lastIndex = start;
    if (HIDDEN.exec(input)) {
      position = HIDDEN.lastIndex;
      continue;
    }

    output += HARMLESS_AFTER_LT.test(input.charAt(start + 1)) ? "<" : "&lt;";
    position = start + 1;
  }

  return output;
}

/**
 * Colours #hashtags in already-sanitized HTML. Only visible text is changed:
 * tags and character codes such as &#39; are left exactly as they are.
 */
export function highlightHashtags(safeHtml: string): string {
  return safeHtml.replace(
    /(<\/?[a-zA-Z][^<>]*>|&#\w+;)|#(\w+)/g,
    (_match, untouched: string | undefined, tag: string) =>
      untouched ?? `<span style="color:#F44444;font-weight:500">#${tag}</span>`,
  );
}

/**
 * True if `text` contains at least one tag from the sanitizer's own
 * allowlist. Post content is authored either as plain text (the compose
 * textarea) or as real HTML (the contenteditable rich-text profile editor),
 * with no stored flag distinguishing the two — callers that need to treat
 * HTML and plain text differently (e.g. translation) should gate on this
 * rather than assuming one or the other.
 */
export function looksLikeHtml(text: string): boolean {
  if (!text) return false;
  const tagNames = Array.from(ALLOWED_TAGS).join("|");
  return new RegExp(`<\\/?(${tagNames})\\b[^>]*>`, "i").test(text);
}

/**
 * Strip ALL HTML tags — returns plain text only.
 * Use for notification snippets, meta descriptions, etc.
 */
export function stripHtml(html: string): string {
  if (!html || typeof html !== "string") return "";
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s{2,}/g, " ")
    .trim();
}
