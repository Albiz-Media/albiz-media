"use client";

import { memo, useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { Bold, Italic, List, ListOrdered, Link as LinkIcon, RemoveFormatting } from "lucide-react";
import { safeHref } from "./editor-utils";
import { Floating } from "./Floating";

type Active = { b: boolean; i: boolean; ul: boolean; ol: boolean; a: boolean };
const NONE: Active = { b: false, i: false, ul: false, ol: false, a: false };

export type FormatBarHandle = { openLink: () => void };

/** The nearest list around the cursor ("UL" or "OL"), if any. */
function closestTag(node: Node | null, root: HTMLElement): "UL" | "OL" | null {
  let n: Node | null = node;
  while (n && n !== root) {
    if (n instanceof HTMLElement && (n.tagName === "UL" || n.tagName === "OL")) return n.tagName;
    n = n.parentNode;
  }
  return null;
}

function anchorAt(node: Node | null, root: HTMLElement): HTMLAnchorElement | null {
  let n: Node | null = node;
  while (n && n !== root) {
    if (n instanceof HTMLAnchorElement) return n;
    n = n.parentNode;
  }
  return null;
}

/**
 * The always-visible formatting row: Bold, Italic | bulleted, numbered list | link, clear.
 * It follows the cursor itself (selectionchange), so the composer around it never redraws when
 * the cursor moves. `onChange` is called after a command so the composer can save the text.
 */
const FormatBarInner = forwardRef<FormatBarHandle, {
  editorRef: React.RefObject<HTMLDivElement | null>;
  onChange: () => void;
  showHint: boolean;
}>(function FormatBar({ editorRef, onChange, showHint }, ref) {
  const [active, setActive] = useState<Active>(NONE);
  const [link, setLink] = useState<{ value: string; existing: boolean } | null>(null);
  const [linkError, setLinkError] = useState(false);
  const saved = useRef<Range | null>(null);
  const linkInput = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const read = () => {
      const editor = editorRef.current;
      const sel = document.getSelection();
      if (!editor || !sel || sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) return;
      const next: Active = {
        b: document.queryCommandState("bold"),
        i: document.queryCommandState("italic"),
        // Lists are read from the page itself: the command-state query misses them in some browsers.
        ul: closestTag(sel.anchorNode, editor) === "UL",
        ol: closestTag(sel.anchorNode, editor) === "OL",
        a: !!anchorAt(sel.anchorNode, editor),
      };
      setActive((cur) => (cur.b === next.b && cur.i === next.i && cur.ul === next.ul && cur.ol === next.ol && cur.a === next.a ? cur : next));
    };
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [editorRef]);

  const run = useCallback((cmd: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false);
    if (cmd === "removeFormat") document.execCommand("unlink", false);
    onChange();
    document.dispatchEvent(new Event("selectionchange"));
  }, [editorRef, onChange]);

  const openLink = useCallback(() => {
    const editor = editorRef.current;
    const sel = document.getSelection();
    if (!editor) return;
    if (!sel || sel.rangeCount === 0 || !editor.contains(sel.anchorNode)) {
      editor.focus();
    }
    const s = document.getSelection();
    saved.current = s && s.rangeCount ? s.getRangeAt(0).cloneRange() : null;
    const a = s ? anchorAt(s.anchorNode, editor) : null;
    setLinkError(false);
    setLink({ value: a?.getAttribute("href") ?? "", existing: !!a });
    requestAnimationFrame(() => linkInput.current?.focus());
  }, [editorRef]);

  useImperativeHandle(ref, () => ({ openLink }), [openLink]);

  // Escape and Cancel put the cursor back where it was; a tap elsewhere just closes the box.
  const closeLink = useCallback((reason: "escape" | "outside" | "other") => {
    setLink(null);
    setLinkError(false);
    if (reason === "escape") {
      const editor = editorRef.current;
      editor?.focus();
      const sel = document.getSelection();
      if (sel && saved.current) { sel.removeAllRanges(); sel.addRange(saved.current); }
    }
  }, [editorRef]);

  const restore = () => {
    const editor = editorRef.current;
    if (!editor) return null;
    editor.focus();
    const sel = document.getSelection();
    if (sel && saved.current) { sel.removeAllRanges(); sel.addRange(saved.current); }
    return sel;
  };

  const applyLink = () => {
    if (!link) return;
    const href = safeHref(link.value);
    if (!href) { setLinkError(true); return; }
    const sel = restore();
    const editor = editorRef.current;
    if (!sel || !editor) return;
    const a = anchorAt(sel.anchorNode, editor);
    if (a) {
      a.setAttribute("href", href);
    } else if (sel.isCollapsed) {
      const safe = href.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
      document.execCommand("insertHTML", false, `<a href="${safe}" target="_blank" rel="noopener noreferrer">${safe}</a>&nbsp;`);
    } else {
      document.execCommand("createLink", false, href);
    }
    setLink(null);
    onChange();
  };

  const removeLink = () => {
    const sel = restore();
    const editor = editorRef.current;
    if (sel && editor) {
      const a = anchorAt(sel.anchorNode, editor);
      if (a) {
        const range = document.createRange();
        range.selectNodeContents(a);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      document.execCommand("unlink", false);
      sel.collapseToEnd();
    }
    setLink(null);
    onChange();
  };

  const btn = (key: keyof Active | "c", label: string, shortcut: string | null, icon: React.ReactNode, action: () => void) => (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
      aria-label={label}
      aria-pressed={key === "c" ? undefined : active[key]}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={`grid h-[34px] w-[34px] place-items-center rounded-[9px] transition-colors ${key !== "c" && active[key] ? "bg-accent-tint text-accent-strong" : "text-muted-strong hover:bg-card"}`}
    >
      {icon}
    </button>
  );
  const mod = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl+";

  return (
    <div ref={bar} className="relative shrink-0 flex items-center gap-0.5 border-t border-subtle bg-background px-3 py-[5px]" role="toolbar" aria-label="Text formatting">
      <Floating open={!!link} onClose={closeLink} anchorRef={bar} prefer="top" align="stretch" label="Add a link" className="p-2.5">
        <div className="flex items-center gap-2">
          <LinkIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          <input
            ref={linkInput}
            value={link?.value ?? ""}
            onChange={(e) => { setLinkError(false); setLink((cur) => (cur ? { ...cur, value: e.target.value } : cur)); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyLink(); } }}
            placeholder="Paste or type a link"
            aria-label="Link address"
            aria-invalid={linkError}
            aria-describedby={linkError ? "composer-link-error" : undefined}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className={`h-[38px] min-w-0 flex-1 rounded-[10px] border-[1.5px] bg-background px-3 text-[14.5px] text-foreground outline-none transition-colors ${linkError ? "border-accent-strong" : "border-border focus:border-accent-strong"}`}
          />
          {link?.existing && (
            <button type="button" onClick={removeLink} className="h-[34px] flex-none rounded-full px-3 text-[13.5px] font-extrabold text-muted-strong hover:bg-card">Remove</button>
          )}
          <button type="button" onClick={() => closeLink("escape")} className="h-[34px] flex-none rounded-full px-3 text-[13.5px] font-bold text-muted-strong hover:bg-card sm:hidden">Cancel</button>
          <button type="button" onClick={applyLink} disabled={!link?.value.trim()} className="h-[34px] flex-none rounded-full bg-accent-strong px-4 text-[13.5px] font-extrabold text-white transition-opacity hover:bg-accent-strong-hover disabled:opacity-40">Apply</button>
        </div>
        {linkError && <p id="composer-link-error" role="alert" className="pl-6 pt-1.5 text-[12.5px] font-semibold text-accent-strong">That doesn&apos;t look like a web address.</p>}
      </Floating>
      {btn("b", "Bold", `${mod}B`, <Bold className="h-[17px] w-[17px]" />, () => run("bold"))}
      {btn("i", "Italic", `${mod}I`, <Italic className="h-[17px] w-[17px]" />, () => run("italic"))}
      <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />
      {btn("ul", "Bulleted list", null, <List className="h-[17px] w-[17px]" />, () => run("insertUnorderedList"))}
      {btn("ol", "Numbered list", null, <ListOrdered className="h-[17px] w-[17px]" />, () => run("insertOrderedList"))}
      <span className="mx-1.5 h-5 w-px bg-border" aria-hidden />
      {btn("a", "Link", `${mod}K`, <LinkIcon className="h-[17px] w-[17px]" />, openLink)}
      {btn("c", "Clear formatting", null, <RemoveFormatting className="h-[17px] w-[17px]" />, () => run("removeFormat"))}
      {showHint && <span className="ml-auto hidden text-[12px] font-semibold text-muted md:block">Tip: type &ldquo;- &rdquo; for a list</span>}
    </div>
  );
});

export const FormatBar = memo(FormatBarInner);
