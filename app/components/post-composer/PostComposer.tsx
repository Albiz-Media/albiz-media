"use client";

import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { AtSign, FileText, Hash, ImagePlus, Loader2, MapPin, Smile, X, AlertCircle } from "lucide-react";
import { AuthContext } from "@/app/lib/contexts";
import { Avatar } from "@/app/components/Avatar";
import { api } from "@/app/lib/api";
import { getCroppedBlob } from "@/app/lib/crop-image";
import {
  MAX_IMAGE_BYTES, MAX_POST_CHARS, MAX_POST_MEDIA, MAX_VIDEO_BYTES, RING_FROM,
  cleanPastedHtml, hashtagsOf, isVideoFile, isVideoUrl, listShortcut, looksLikeUrl, safeHref, tokenBeforeCaret, tokenSpans,
} from "./editor-utils";
import { FormatBar, type FormatBarHandle } from "./FormatBar";
import { MediaTiles, type ComposerMedia } from "./MediaTiles";
import { AudiencePicker, type Scope, type Visibility } from "./AudiencePicker";
import { Floating } from "./Floating";
import { DraftsView, type DraftRow } from "./DraftsView";
import { CropStep, type CropAspect } from "./CropStep";
import { uploadWithProgress } from "./upload";

/** Opens the composer on its Drafts page (the "View drafts" button on the saved message). */
export const OPEN_POST_DRAFTS_EVENT = "albiz-open-post-drafts";

const EMOJIS = ["😀", "😂", "😍", "🥳", "😎", "🤔", "🙏", "👏", "🙌", "💪", "👍", "🔥", "🎉", "🚀", "💡", "✅", "📈", "💼", "🤝", "❤️", "⭐", "🌍", "📣", "☕"];
const LOCATIONS = [
  "Dubai, UAE", "Abu Dhabi, UAE", "Riyadh, Saudi Arabia", "Doha, Qatar", "Cairo, Egypt", "London, UK",
  "New York, NY", "San Francisco, CA", "Singapore", "Mumbai, India", "Bangalore, India", "Berlin, Germany",
];

type Suggest = { kind: "mention" | "tag"; query: string };
type MentionHit = { id: number; name: string; handle: string; avatar?: string | null };

/** A tiny pub/sub so the character ring follows typing without redrawing the sheet. */
function lengthBus() {
  let value = 0;
  const subs = new Set<(n: number) => void>();
  return {
    get: () => value,
    set: (n: number) => { if (n !== value) { value = n; subs.forEach((s) => s(n)); } },
    subscribe: (s: (n: number) => void) => { subs.add(s); return () => { subs.delete(s); }; },
  };
}
type LengthBus = ReturnType<typeof lengthBus>;

const CharRing = memo(function CharRing({ bus }: { bus: LengthBus }) {
  const [used, setUsed] = useState(bus.get());
  useEffect(() => bus.subscribe(setUsed), [bus]);
  if (used < RING_FROM) return null;
  const left = MAX_POST_CHARS - used;
  const r = 11;
  const c = 2 * Math.PI * r;
  const color = left < 0 ? "var(--accent-strong)" : left <= 100 ? "#D97706" : "var(--accent-strong)";
  return (
    <div className="relative grid h-[26px] w-[26px] place-items-center text-[11px] font-extrabold tabular-nums" style={{ color }} title={`${left} characters left`} aria-live="polite" aria-label={`${left} characters left`}>
      <svg viewBox="0 0 26 26" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="13" cy="13" r={r} stroke="var(--border)" strokeWidth="2.5" fill="none" />
        <circle cx="13" cy="13" r={r} stroke={color} strokeWidth="2.5" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(used / MAX_POST_CHARS, 1))} strokeLinecap="round" />
      </svg>
      {left <= 100 ? left : ""}
    </div>
  );
});

let keySeq = 0;
const newKey = () => `m${Date.now().toString(36)}${(keySeq++).toString(36)}`;

/** Colours @names and #tags with the CSS Custom Highlight API: no change to the text itself. */
function paintTokens(root: HTMLElement) {
  const reg = (globalThis as any).CSS?.highlights;
  const HighlightCtor = (globalThis as any).Highlight;
  if (!reg || !HighlightCtor) return;
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.textContent ?? "";
    if (!text.includes("@") && !text.includes("#")) continue;
    for (const [a, b] of tokenSpans(text)) {
      const r = document.createRange();
      r.setStart(n, a);
      r.setEnd(n, b);
      ranges.push(r);
    }
  }
  reg.set("albiz-composer-tokens", new HighlightCtor(...ranges));
}

function caretTextNode(): { node: Text; offset: number } | null {
  const sel = document.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const node = sel.anchorNode;
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  return { node: node as Text, offset: sel.anchorOffset };
}

export default function PostComposer({ onClose, onPosted, startIn = "compose" }: {
  onClose: () => void;
  onPosted?: () => void;
  startIn?: "compose" | "drafts";
}) {
  const { currentUserId, userProfile } = useContext(AuthContext);
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const formatBar = useRef<FormatBarHandle>(null);
  const bus = useMemo(lengthBus, []);
  const paintFrame = useRef(0);
  const aborts = useRef(new Map<string, () => void>());
  const objectUrls = useRef(new Set<string>());
  const lastAction = useRef<"post" | "draft">("post");

  const [view, setView] = useState<"compose" | "drafts">(startIn);
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [scope, setScope] = useState<Scope>("GLOBAL");
  const [location, setLocation] = useState("");
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationQuery, setLocationQuery] = useState("");
  const [media, setMedia] = useState<ComposerMedia[]>([]);
  const [hasText, setHasText] = useState(false);
  const [overLimit, setOverLimit] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [posting, setPosting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<DraftRow | null>(null);
  const [drafts, setDrafts] = useState<DraftRow[] | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [hits, setHits] = useState<Array<{ key: string; label: string; sub?: string; insert: string; avatar?: string | null }>>([]);
  const [hitIndex, setHitIndex] = useState(0);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const emojiButton = useRef<HTMLButtonElement>(null);
  const closeEmoji = useCallback(() => setEmojiOpen(false), []);
  // Stable callbacks, so the memoised audience pill doesn't redraw while the user types.
  const pickVisibility = useCallback((v: Visibility) => { setVisibility(v); setDirty(true); }, []);
  const pickScope = useCallback((v: Scope) => { setScope(v); setDirty(true); }, []);
  const suggestList = useRef<HTMLUListElement>(null);
  const locationBox = useRef<HTMLDivElement>(null);
  const [crop, setCrop] = useState<{ queue: Array<{ file: File; src: string; replaceKey?: string }>; total: number; done: number } | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspect>("original");
  const [cropBusy, setCropBusy] = useState(false);

  const uploading = media.some((m) => !m.url && !m.failed);
  const failedUploads = media.some((m) => m.failed);
  const busy = posting || saving;
  const canPost = (hasText || media.length > 0) && !overLimit && !uploading && !failedUploads && !busy;
  const firstName = (userProfile?.name ?? "").split(" ")[0] || "there";

  // ── Drafts ──────────────────────────────────────────────────────────────
  const loadDrafts = useCallback(async () => {
    try {
      const res = await fetch(`/api/posts?status=drafts&userId=${currentUserId}`);
      setDrafts(res.ok ? ((await res.json()) as DraftRow[]).filter((d: any) => d.type === "post") : []);
    } catch {
      setDrafts([]);
    }
  }, [currentUserId]);
  useEffect(() => { if (currentUserId) loadDrafts(); }, [currentUserId, loadDrafts]);

  // ── Editor ──────────────────────────────────────────────────────────────
  const syncFromEditor = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const len = (el.innerText || "").replace(/\n$/, "").length;
    bus.set(len);
    setHasText((el.textContent || "").trim().length > 0);
    setOverLimit(len > MAX_POST_CHARS);
    cancelAnimationFrame(paintFrame.current);
    paintFrame.current = requestAnimationFrame(() => paintTokens(el));
  }, [bus]);

  const onEdited = useCallback(() => {
    setDirty(true);
    setError(null);
    syncFromEditor();
  }, [syncFromEditor]);

  const readSuggest = useCallback(() => {
    const at = caretTextNode();
    const editor = editorRef.current;
    if (!at || !editor || !editor.contains(at.node)) { setSuggest(null); return; }
    const token = tokenBeforeCaret((at.node.textContent ?? "").slice(0, at.offset));
    setSuggest((cur) => (token ? (cur && cur.kind === token.kind && cur.query === token.query ? cur : { kind: token.kind, query: token.query }) : null));
  }, []);

  // Fetches @people and #tags for what is being typed (debounced, stale answers dropped).
  useEffect(() => {
    if (!suggest) { setHits([]); return; }
    const q = suggest.query;
    if (suggest.kind === "mention" && q.length === 0) { setHits([]); return; }
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        if (suggest.kind === "mention") {
          const res = await fetch(`/api/users/search?q=${encodeURIComponent(q)}&exclude=${currentUserId}`, { signal: ctrl.signal });
          const people: MentionHit[] = res.ok ? await res.json() : [];
          setHits(people.slice(0, 6).map((p) => ({ key: `u${p.id}`, label: p.name, sub: `@${p.handle}`, insert: `@${p.handle} `, avatar: p.avatar })));
        } else {
          const res = await fetch(`/api/hashtag/search?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
          const body = res.ok ? await res.json() : { results: [] };
          const tags: Array<{ tag: string; uses: number }> = body.results ?? [];
          const list = tags.slice(0, 6).map((t) => ({ key: `t${t.tag}`, label: `#${t.tag}`, sub: `${t.uses} ${t.uses === 1 ? "post" : "posts"}`, insert: `#${t.tag} ` }));
          if (q && !tags.some((t) => t.tag === q.toLowerCase())) list.unshift({ key: `new${q}`, label: `#${q}`, sub: "New tag", insert: `#${q} ` });
          setHits(list);
        }
        setHitIndex(0);
      } catch { /* aborted or offline: keep typing */ }
    }, 150);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [suggest, currentUserId]);

  const pickHit = useCallback((insert: string) => {
    const at = caretTextNode();
    const token = at ? tokenBeforeCaret((at.node.textContent ?? "").slice(0, at.offset)) : null;
    if (!at || !token) return;
    const sel = document.getSelection()!;
    const range = document.createRange();
    range.setStart(at.node, at.offset - token.length);
    range.setEnd(at.node, at.offset);
    sel.removeAllRanges();
    sel.addRange(range);
    document.execCommand("insertText", false, insert);
    setSuggest(null);
    onEdited();
  }, [onEdited]);

  const insertAtCaret = useCallback((text: string) => {
    const el = editorRef.current;
    if (!el) return;
    const sel = document.getSelection();
    if (!sel || !el.contains(sel.anchorNode)) {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(r);
    }
    document.execCommand("insertText", false, text);
    onEdited();
    readSuggest();
  }, [onEdited, readSuggest]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (suggest && hits.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setHitIndex((i) => (i + 1) % hits.length); return; }
      if (e.key === "ArrowUp") { e.preventDefault(); setHitIndex((i) => (i - 1 + hits.length) % hits.length); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); pickHit(hits[hitIndex]?.insert ?? hits[0].insert); return; }
      if (e.key === "Escape") { e.preventDefault(); setSuggest(null); return; }
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); formatBar.current?.openLink(); return; }
    if (e.key === " " && !e.metaKey && !e.ctrlKey) {
      // "- " or "1. " at the start of a line starts a list.
      const sel = document.getSelection();
      const el = editorRef.current;
      if (!sel || !sel.isCollapsed || !el || sel.rangeCount === 0) return;
      let block: Node | null = sel.anchorNode;
      while (block && block !== el && !(block instanceof HTMLElement && /^(DIV|P|LI)$/.test(block.tagName))) block = block.parentNode;
      if (!block || (block instanceof HTMLElement && block.tagName === "LI")) return;
      const before = document.createRange();
      before.setStart(block, 0);
      before.setEnd(sel.anchorNode!, sel.anchorOffset);
      const cmd = listShortcut(before.toString());
      if (!cmd) return;
      e.preventDefault();
      sel.removeAllRanges();
      sel.addRange(before);
      document.execCommand("delete", false);
      document.execCommand(cmd, false);
      onEdited();
    }
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    const sel = document.getSelection();
    e.preventDefault();
    if (sel && !sel.isCollapsed && looksLikeUrl(text)) {
      document.execCommand("createLink", false, safeHref(text)!);
    } else if (html) {
      document.execCommand("insertHTML", false, cleanPastedHtml(html));
    } else {
      document.execCommand("insertText", false, text);
    }
    onEdited();
  };

  // ── Media ───────────────────────────────────────────────────────────────
  const track = (url: string) => { objectUrls.current.add(url); return url; };

  const startUpload = useCallback((key: string, file: File) => {
    const kind = isVideoFile(file) ? "video" : "image";
    let last = -10;
    const job = uploadWithProgress(file, currentUserId, kind === "video" ? "videos" : "posts", (p) => {
      if (p - last < 5 && p !== 100) return;
      last = p;
      setMedia((list) => list.map((m) => (m.key === key ? { ...m, progress: p } : m)));
    });
    aborts.current.set(key, job.abort);
    job.promise.then(
      (url) => setMedia((list) => list.map((m) => (m.key === key ? { ...m, url, progress: 100, failed: false } : m))),
      (err) => {
        if ((err as Error)?.name === "AbortError") return;
        setMedia((list) => list.map((m) => (m.key === key ? { ...m, failed: true } : m)));
      },
    ).finally(() => aborts.current.delete(key));
  }, [currentUserId]);

  const addFiles = useCallback((files: File[]) => {
    setNote(null);
    const room = MAX_POST_MEDIA - media.length - (crop?.queue.length ?? 0);
    if (room <= 0) { setNote(`A post can have up to ${MAX_POST_MEDIA} photos or videos.`); return; }
    const accepted: File[] = [];
    let tooBig = 0;
    for (const f of files) {
      if (!f.type.startsWith("image/") && !f.type.startsWith("video/")) continue;
      if (f.size > (isVideoFile(f) ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES)) { tooBig++; continue; }
      accepted.push(f);
    }
    const taken = accepted.slice(0, room);
    if (tooBig) setNote("Photos can be up to 10 MB and videos up to 100 MB. Larger files were left out.");
    else if (accepted.length > room) setNote(`Only ${room} more fit: a post can have up to ${MAX_POST_MEDIA}.`);
    const videos = taken.filter(isVideoFile);
    const images = taken.filter((f) => !isVideoFile(f));
    if (videos.length) {
      const items = videos.map((file) => ({ key: newKey(), url: null, preview: track(URL.createObjectURL(file)), kind: "video" as const, progress: 0, file }));
      setMedia((list) => [...list, ...items]);
      items.forEach((it) => startUpload(it.key, it.file));
      setDirty(true);
    }
    if (images.length) {
      const queue = images.map((file) => ({ file, src: track(URL.createObjectURL(file)) }));
      setCrop((cur) => cur ? { ...cur, queue: [...cur.queue, ...queue], total: cur.total + queue.length } : { queue, total: queue.length, done: 0 });
    }
  }, [media.length, crop, startUpload]);

  const finishCropItem = () => {
    setCrop((cur) => {
      if (!cur) return null;
      const queue = cur.queue.slice(1);
      return queue.length ? { ...cur, queue, done: cur.done + 1 } : null;
    });
  };

  const confirmCrop = async (area: { x: number; y: number; width: number; height: number }) => {
    const current = crop?.queue[0];
    if (!current) return;
    setCropBusy(true);
    try {
      const blob = await getCroppedBlob(current.src, area);
      const cropped = new File([blob], "post.jpg", { type: "image/jpeg" });
      const preview = track(URL.createObjectURL(cropped));
      if (current.replaceKey) {
        const key = current.replaceKey;
        aborts.current.get(key)?.();
        setMedia((list) => list.map((m) => (m.key === key ? { ...m, url: null, preview, progress: 0, failed: false } : m)));
        startUpload(key, cropped);
      } else {
        const key = newKey();
        setMedia((list) => [...list, { key, url: null, preview, kind: "image", progress: 0, file: current.file }]);
        startUpload(key, cropped);
      }
      setDirty(true);
      finishCropItem();
    } catch {
      setNote("That photo couldn't be read. Try another one.");
      finishCropItem();
    } finally {
      setCropBusy(false);
    }
  };

  const removeMedia = useCallback((key: string) => {
    aborts.current.get(key)?.();
    setMedia((list) => list.filter((m) => m.key !== key));
    setDirty(true);
  }, []);
  const moveMedia = useCallback((from: number, to: number) => {
    setMedia((list) => {
      if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
      const next = list.slice();
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
    setDirty(true);
  }, []);
  const editMedia = useCallback((key: string) => {
    const item = media.find((m) => m.key === key);
    if (!item?.file) return;
    setCrop({ queue: [{ file: item.file, src: track(URL.createObjectURL(item.file)), replaceKey: key }], total: 1, done: 0 });
  }, [media]);
  const retryMedia = useCallback((key: string) => {
    const item = media.find((m) => m.key === key);
    if (!item?.file) { removeMedia(key); return; }
    setMedia((list) => list.map((m) => (m.key === key ? { ...m, failed: false, progress: 0 } : m)));
    startUpload(key, item.file);
  }, [media, removeMedia, startUpload]);
  const openPicker = useCallback(() => fileInput.current?.click(), []);

  useEffect(() => {
    const urls = objectUrls.current;
    const jobs = aborts.current;
    return () => {
      jobs.forEach((abort) => abort());
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  // ── Saving ──────────────────────────────────────────────────────────────
  const payload = () => {
    const html = editorRef.current?.innerHTML ?? "";
    const text = editorRef.current?.textContent?.trim() ?? "";
    return {
      content: text ? html : "",
      description: location,
      media: media.flatMap((m) => (m.url ? [m.url] : [])),
      tags: hashtagsOf(html),
      contentScope: scope,
      visibility,
    };
  };

  const errorText = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err ?? "");
    if (msg.includes("403")) return "Posting needs a Circle account.";
    if (msg.includes("429")) return "You're posting too fast. Wait a moment and try again.";
    return null;
  };

  const publish = async () => {
    if (!canPost) return;
    lastAction.current = "post";
    setPosting(true);
    setError(null);
    try {
      const body = payload();
      if (editingDraftId) {
        const res = await api.editPost(editingDraftId, { ...body, status: "published" });
        if (!res || res.error) throw new Error(res?.error || "edit failed");
      } else {
        await api.createPost({ userId: currentUserId, type: "post", ...body, description: body.description || undefined });
      }
      window.dispatchEvent(new Event("albiz-post-created"));
      onPosted?.();
      setDirty(false);
      onClose();
      toast.success(visibility === "circle" ? "Posted to Circle members" : "Posted");
    } catch (err) {
      setError(`${errorText(err) ?? "Couldn't post."} Your text and photos are kept.`);
    } finally {
      setPosting(false);
    }
  };

  const saveDraft = async () => {
    if (busy || uploading) return;
    if (!hasText && media.length === 0) { setError("Write something or add a photo before saving a draft."); return; }
    lastAction.current = "draft";
    setSaving(true);
    setError(null);
    try {
      const body = payload();
      if (editingDraftId) {
        const res = await api.editPost(editingDraftId, body);
        if (!res || res.error) throw new Error(res?.error || "edit failed");
      } else {
        await api.createPost({ userId: currentUserId, type: "post", ...body, description: body.description || undefined, status: "draft" });
      }
      setDirty(false);
      onClose();
      toast.success("Draft saved", {
        action: { label: "View drafts", onClick: () => window.dispatchEvent(new Event(OPEN_POST_DRAFTS_EVENT)) },
      });
    } catch (err) {
      setError(`${errorText(err) ?? "Couldn't save the draft."} Your text and photos are kept.`);
    } finally {
      setSaving(false);
    }
  };

  const requestClose = useCallback(() => {
    if (posting || saving) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }, [dirty, posting, saving, onClose]);

  // Lists that open inside the scroll area (suggestions, location search) are brought into view,
  // so they never open below the fold of a short composer.
  const showSuggest = !!suggest && hits.length > 0;
  useEffect(() => { if (showSuggest) suggestList.current?.scrollIntoView({ block: "nearest" }); }, [showSuggest, hits.length]);
  useEffect(() => { if (locationOpen) locationBox.current?.scrollIntoView({ block: "nearest" }); }, [locationOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || crop) return;
      if (confirmClose) { setConfirmClose(false); return; }
      requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose, crop, confirmClose]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (startIn === "compose") requestAnimationFrame(() => editorRef.current?.focus());
    return () => {
      document.body.style.overflow = prev;
      (globalThis as any).CSS?.highlights?.delete("albiz-composer-tokens");
    };
  }, [startIn]);

  // ── Drafts: open and delete ─────────────────────────────────────────────
  const openDraft = useCallback((d: DraftRow) => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = d.content ?? "";
    const list = d.media?.length ? d.media : d.image ? [{ url: d.image, kind: isVideoUrl(d.image) ? "video" : "image" }] : [];
    aborts.current.forEach((abort) => abort());
    setMedia(list.map((m) => ({ key: newKey(), url: m.url, preview: m.url, kind: m.kind === "video" ? "video" : "image", progress: 100 })));
    setLocation(d.description ?? "");
    setScope((["GLOBAL", "REGIONAL", "LOCAL"] as const).includes(d.contentScope as Scope) ? (d.contentScope as Scope) : "GLOBAL");
    setVisibility(d.visibility === "circle" ? "circle" : "public");
    setEditingDraftId(d.id);
    setDirty(false);
    setError(null);
    setPendingDraft(null);
    setView("compose");
    syncFromEditor();
    requestAnimationFrame(() => {
      el.focus();
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      document.getSelection()?.removeAllRanges();
      document.getSelection()?.addRange(r);
    });
  }, [syncFromEditor]);

  const chooseDraft = useCallback((d: DraftRow) => {
    if (dirty && editingDraftId !== d.id) setPendingDraft(d);
    else openDraft(d);
  }, [dirty, editingDraftId, openDraft]);

  const deleteDraft = useCallback(async (id: number) => {
    try {
      const res = await api.deletePost(id);
      if (res && (res as any).error) throw new Error("delete");
      setDrafts((list) => (list ?? []).filter((d) => d.id !== id));
      if (editingDraftId === id) setEditingDraftId(null);
      return true;
    } catch {
      toast.error("Couldn't delete that draft. Try again.");
      return false;
    }
  }, [editingDraftId]);

  const backToCompose = useCallback(() => setView("compose"), []);

  // ── Layout ──────────────────────────────────────────────────────────────
  const draftCount = drafts?.length ?? 0;
  const locations = locationQuery.trim()
    ? LOCATIONS.filter((l) => l.toLowerCase().includes(locationQuery.trim().toLowerCase()))
    : LOCATIONS;
  const title = editingDraftId ? "Edit draft" : "Create post";

  const postButton = (compact: boolean) => (
    <button
      type="button"
      onClick={publish}
      disabled={!canPost}
      className={`flex items-center justify-center gap-2 rounded-full bg-accent-strong font-extrabold text-white transition-colors hover:bg-accent-strong-hover disabled:opacity-40 ${compact ? "h-[34px] min-w-[72px] px-4 text-[14.5px]" : "h-[38px] min-w-[96px] px-5 text-[15px]"}`}
    >
      {posting ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Posting…</> : "Post"}
    </button>
  );

  return (
    <>
      {crop && crop.queue[0] && (
        <CropStep
          src={crop.queue[0].src}
          position={crop.done + 1}
          total={crop.total}
          aspect={cropAspect}
          onAspect={setCropAspect}
          busy={cropBusy}
          cancelLabel={crop.queue[0].replaceKey ? "Cancel" : crop.total > 1 ? "Skip this photo" : "Cancel"}
          onCancel={finishCropItem}
          onConfirm={confirmCrop}
        />
      )}
      <div className="fixed inset-0 z-[200] flex items-center justify-center md:p-6">
        <div className="absolute inset-0 hidden bg-black/45 backdrop-blur-[3px] md:block" onClick={requestClose} />
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="composer-title"
          onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
          onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)); } }}
          className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-background md:h-auto md:max-h-[86vh] md:w-[600px] md:rounded-[20px] md:shadow-[0_24px_64px_rgba(0,0,0,0.28),0_2px_8px_rgba(0,0,0,0.08)] md:animate-scale-in"
        >
          <input ref={fileInput} type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => { addFiles(Array.from(e.target.files ?? [])); e.target.value = ""; }} />

          {view === "drafts" ? (
            <DraftsView drafts={drafts} editingId={editingDraftId} onBack={backToCompose} onOpen={chooseDraft} onDelete={deleteDraft} />
          ) : null}

          <div className={view === "drafts" ? "hidden" : "flex min-h-0 flex-1 flex-col"}>
            {/* Header */}
            <div className="grid h-[52px] flex-none grid-cols-[64px_1fr_96px] items-center border-b border-subtle px-3 md:h-14 md:grid-cols-[112px_1fr_112px]">
              <button type="button" onClick={requestClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full text-muted-strong hover:bg-card">
                <X className="h-5 w-5" />
              </button>
              <h2 id="composer-title" className="text-center text-[17px] font-extrabold tracking-[-.1px] text-foreground">{title}</h2>
              <div className="flex justify-end">
                <span className="md:hidden">{postButton(true)}</span>
                <button type="button" onClick={() => setView("drafts")} className="hidden h-8 items-center gap-1.5 rounded-full px-3 text-[13.5px] font-bold text-accent-strong hover:bg-accent-tint md:flex">
                  <FileText className="h-4 w-4" aria-hidden />Drafts
                  {draftCount > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent-tint px-1.5 text-[12px] text-accent-on-tint">{draftCount}</span>}
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2 pt-4">
              <div className="flex items-center gap-3">
                <Avatar src={userProfile?.avatar} name={userProfile?.name} size={44} />
                <div className="min-w-0">
                  <div className="truncate text-[15.5px] font-bold leading-tight text-foreground">{userProfile?.name || "You"}</div>
                  <AudiencePicker visibility={visibility} scope={scope} onVisibility={pickVisibility} onScope={pickScope} />
                </div>
              </div>

              <div
                ref={editorRef}
                contentEditable={!busy}
                suppressContentEditableWarning
                role="textbox"
                aria-multiline="true"
                aria-label="Post text"
                data-placeholder={`Share an update, ${firstName}…`}
                onInput={() => { onEdited(); readSuggest(); }}
                onKeyDown={onKeyDown}
                onKeyUp={(e) => { if (e.key.startsWith("Arrow") && !(suggest && hits.length)) readSuggest(); }}
                onClick={readSuggest}
                onPaste={onPaste}
                onBlur={() => window.setTimeout(() => setSuggest(null), 150)}
                className="composer-editor mt-3.5 min-h-[110px] text-[17px] leading-[1.55] text-body outline-none md:text-[17.5px] empty:before:pointer-events-none empty:before:text-muted empty:before:content-[attr(data-placeholder)] [&_a]:text-accent-strong [&_a]:underline [&_a]:underline-offset-[3px] [&_b]:font-extrabold [&_b]:text-foreground [&_i]:italic [&_li]:my-0.5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-[22px] [&_strong]:font-extrabold [&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-[22px]"
              />

              {suggest && hits.length > 0 && (
                <ul ref={suggestList} role="listbox" aria-label={suggest.kind === "mention" ? "People" : "Tags"} onMouseDown={(e) => e.preventDefault()} className="mt-2 overflow-hidden rounded-xl border border-border bg-background shadow-[0_4px_16px_rgba(0,0,0,0.08)]">
                  {hits.map((h, i) => (
                    <li key={h.key} role="option" aria-selected={i === hitIndex}>
                      <button type="button" onClick={() => pickHit(h.insert)} className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm ${i === hitIndex ? "bg-surface-raised" : "hover:bg-surface-raised"}`}>
                        {suggest.kind === "mention"
                          ? <Avatar src={h.avatar ?? undefined} name={h.label} size={28} />
                          : <span className="grid h-7 w-7 place-items-center rounded-full bg-accent-tint text-accent-strong"><Hash className="h-3.5 w-3.5" aria-hidden /></span>}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-foreground">{h.label}</span>
                          {h.sub && <span className="block truncate text-[12px] text-muted">{h.sub}</span>}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {media.length > 0 && (
                <MediaTiles items={media} onRemove={removeMedia} onMove={moveMedia} onAdd={openPicker} onEdit={editMedia} onRetry={retryMedia} />
              )}
              {note && <p role="status" className="mt-2 text-[12.5px] font-semibold text-accent-strong">{note}</p>}

              {location && !locationOpen && (
                <div className="mt-3 inline-flex h-[30px] items-center gap-1.5 rounded-full bg-accent-tint pl-2.5 pr-1.5 text-[13px] font-bold text-accent-on-tint">
                  <MapPin className="h-[15px] w-[15px]" aria-hidden />{location}
                  <button type="button" onClick={() => { setLocation(""); setDirty(true); }} aria-label="Remove location" className="grid h-5 w-5 place-items-center rounded-full hover:bg-background/60"><X className="h-3 w-3" /></button>
                </div>
              )}
              {locationOpen && (
                <div ref={locationBox} className="mt-3 overflow-hidden rounded-xl border border-border">
                  <div className="flex items-center gap-2 border-b border-subtle px-3 py-2">
                    <MapPin className="h-4 w-4 flex-none text-muted" aria-hidden />
                    <input
                      autoFocus
                      value={locationQuery}
                      onChange={(e) => setLocationQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && locationQuery.trim()) { e.preventDefault(); setLocation(locationQuery.trim()); setLocationOpen(false); setLocationQuery(""); setDirty(true); }
                        if (e.key === "Escape") { e.preventDefault(); setLocationOpen(false); }
                      }}
                      placeholder="Search a city"
                      aria-label="Location"
                      className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
                    />
                    <button type="button" onClick={() => setLocationOpen(false)} aria-label="Close location" className="text-muted hover:text-muted-strong"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="max-h-[160px] overflow-y-auto">
                    {locations.map((l) => (
                      <button key={l} type="button" onClick={() => { setLocation(l); setLocationOpen(false); setLocationQuery(""); setDirty(true); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-body hover:bg-surface-raised">
                        <MapPin className="h-3.5 w-3.5 flex-none text-muted" aria-hidden />{l}
                      </button>
                    ))}
                    {locationQuery.trim() && !locations.includes(locationQuery.trim()) && (
                      <button type="button" onClick={() => { setLocation(locationQuery.trim()); setLocationOpen(false); setLocationQuery(""); setDirty(true); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-accent-strong hover:bg-surface-raised">
                        <MapPin className="h-3.5 w-3.5 flex-none" aria-hidden />Use &ldquo;{locationQuery.trim()}&rdquo;
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div role="alert" className="mx-3.5 mt-1.5 flex flex-none items-center gap-2.5 rounded-xl border border-accent-tint-border bg-accent-tint px-3 py-2.5 text-[13.5px] font-semibold text-accent-on-tint">
                <AlertCircle className="h-[18px] w-[18px] flex-none" aria-hidden />
                <span className="min-w-0 flex-1">{error}</span>
                {(hasText || media.length > 0) && (
                  <button type="button" onClick={() => (lastAction.current === "draft" ? saveDraft() : publish())} className="flex-none font-extrabold text-accent-strong underline underline-offset-[3px]">Try again</button>
                )}
              </div>
            )}

            <FormatBar ref={formatBar} editorRef={editorRef} onChange={onEdited} showHint={!hasText} />

            {/* Footer */}
            <div className="relative flex flex-none items-center justify-between border-t border-subtle bg-background py-2.5 pl-3 pr-3.5 max-md:pb-[max(10px,env(safe-area-inset-bottom))]">
              <Floating open={emojiOpen} onClose={closeEmoji} anchorRef={emojiButton} prefer="top" role="menu" label="Emoji" className="grid w-[296px] grid-cols-8 gap-0.5 p-2">
                {EMOJIS.map((em) => (
                  <button key={em} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertAtCaret(em)} className="grid h-9 w-9 place-items-center rounded-lg text-[20px] hover:bg-card" aria-label={`Insert ${em}`}>{em}</button>
                ))}
              </Floating>
              <div className="flex gap-0.5 text-accent-strong">
                {[
                  { label: "Photo or video", icon: ImagePlus, on: false, action: openPicker, disabled: media.length >= MAX_POST_MEDIA },
                  { label: "Location", icon: MapPin, on: !!location || locationOpen, action: () => setLocationOpen((v) => !v), disabled: false },
                  { label: "Hashtag", icon: Hash, on: suggest?.kind === "tag", action: () => insertAtCaret(editorRef.current?.textContent?.match(/\S$/) ? " #" : "#"), disabled: false },
                  { label: "Mention someone", icon: AtSign, on: suggest?.kind === "mention", action: () => insertAtCaret(editorRef.current?.textContent?.match(/\S$/) ? " @" : "@"), disabled: false },
                  { label: "Emoji", icon: Smile, on: emojiOpen, action: () => setEmojiOpen((v) => !v), disabled: false },
                ].map((t) => (
                  <button
                    key={t.label}
                    ref={t.label === "Emoji" ? emojiButton : undefined}
                    type="button"
                    aria-expanded={t.label === "Emoji" ? emojiOpen : undefined}
                    title={t.label}
                    aria-label={t.label}
                    disabled={t.disabled || busy}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={t.action}
                    className={`grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-accent-tint disabled:opacity-40 ${t.on ? "bg-accent-tint" : ""}`}
                  >
                    <t.icon className="h-5 w-5" aria-hidden />
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2.5">
                <CharRing bus={bus} />
                <button type="button" onClick={() => setView("drafts")} aria-label={`Drafts${draftCount ? `, ${draftCount}` : ""}`} className="relative grid h-9 w-9 place-items-center rounded-full text-accent-strong hover:bg-accent-tint md:hidden">
                  <FileText className="h-5 w-5" aria-hidden />
                  {draftCount > 0 && <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-accent-strong px-1 text-[10px] font-bold text-white">{draftCount}</span>}
                </button>
                <button
                  type="button"
                  onClick={saveDraft}
                  disabled={busy || uploading || (!hasText && media.length === 0)}
                  className="hidden h-[38px] min-w-[112px] items-center justify-center gap-2 whitespace-nowrap rounded-full border border-border-strong px-4 text-[14.5px] font-bold text-foreground transition-colors hover:bg-card disabled:opacity-40 md:flex"
                >
                  {saving ? <><Loader2 className="h-4 w-4 animate-spin" aria-hidden />Saving…</> : editingDraftId ? "Update draft" : "Save draft"}
                </button>
                <span className="hidden md:block">{postButton(false)}</span>
              </div>
            </div>
          </div>

          {/* Close with unsaved work */}
          {confirmClose && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-black/35 p-5" onClick={() => setConfirmClose(false)}>
              <div role="alertdialog" aria-labelledby="discard-title" className="w-full max-w-[320px] rounded-[20px] bg-background px-5 pb-4 pt-[22px] text-center shadow-[0_20px_50px_rgba(0,0,0,0.3)]" onClick={(e) => e.stopPropagation()}>
                <h3 id="discard-title" className="text-[19px] font-extrabold text-foreground">Save this as a draft?</h3>
                <p className="mt-1.5 text-[14px] leading-[1.45] text-muted-strong">You can finish it later from Drafts. Discarding removes your text and photos.</p>
                <div className="mt-[18px] flex flex-col gap-2">
                  <button type="button" disabled={uploading} onClick={() => { setConfirmClose(false); saveDraft(); }} className="h-11 rounded-full bg-accent-strong text-[15px] font-extrabold text-white disabled:opacity-50">{uploading ? "Wait for uploads…" : "Save draft"}</button>
                  <button type="button" onClick={onClose} className="h-11 rounded-full text-[15px] font-extrabold text-accent-strong hover:bg-accent-tint">Discard</button>
                  <button type="button" autoFocus onClick={() => setConfirmClose(false)} className="h-11 rounded-full border border-border-strong text-[15px] font-extrabold text-foreground hover:bg-card">Keep editing</button>
                </div>
              </div>
            </div>
          )}

          {/* Opening a draft over unsaved work */}
          {pendingDraft && (
            <div className="absolute inset-0 z-30 grid place-items-center bg-black/35 p-5" onClick={() => setPendingDraft(null)}>
              <div role="alertdialog" aria-labelledby="replace-title" className="w-full max-w-[320px] rounded-[20px] bg-background px-5 pb-4 pt-[22px] text-center shadow-[0_20px_50px_rgba(0,0,0,0.3)]" onClick={(e) => e.stopPropagation()}>
                <h3 id="replace-title" className="text-[19px] font-extrabold text-foreground">Open this draft?</h3>
                <p className="mt-1.5 text-[14px] leading-[1.45] text-muted-strong">What you&apos;ve written now will be replaced.</p>
                <div className="mt-[18px] flex flex-col gap-2">
                  <button type="button" onClick={() => openDraft(pendingDraft)} className="h-11 rounded-full bg-accent-strong text-[15px] font-extrabold text-white">Open draft</button>
                  <button type="button" autoFocus onClick={() => setPendingDraft(null)} className="h-11 rounded-full border border-border-strong text-[15px] font-extrabold text-foreground hover:bg-card">Keep what I wrote</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
