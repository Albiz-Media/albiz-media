"use client";



import Image from "next/image";

import Link from "next/link";

import { useState, useEffect, useRef, useContext, useCallback } from "react";

import { usePathname } from "next/navigation";

import { FollowingContext, AuthContext, StoryContext } from "@/app/lib/contexts";

import { quickSnapshot } from "@/app/lib/data";

import { Avatar } from "@/app/components/Avatar";

import { Circle, Check, Bookmark, Search, FolderPlus, ChevronLeft, ChevronRight, ChevronDown, Plus, X, ArrowUp, Loader2, LinkIcon, MessageCircle, Share2, Briefcase, Send, Heart } from "lucide-react";

import { api } from "@/app/lib/api";
import { showToast, copyToClipboard } from "@/app/lib/capacitor";
import { formatDate } from "@/app/lib/format-date";
import { useContentTranslation } from "@/app/lib/useContentTranslation";
import type { CommentItem } from "@/app/lib/useComments";



interface LocaleLanguage { code: string; name: string; nativeName: string }

// Module-level cache: the language list is static per server/session, so
// every TranslateControl instance on a page (one per post/comment/story)
// shares a single fetch instead of each firing its own on first open.
let localeLanguagesCache: LocaleLanguage[] | null = null;
let localeLanguagesPromise: Promise<LocaleLanguage[]> | null = null;

function loadLocaleLanguages(): Promise<LocaleLanguage[]> {
  if (localeLanguagesCache) return Promise.resolve(localeLanguagesCache);
  if (!localeLanguagesPromise) {
    localeLanguagesPromise = fetch("/api/locale?type=languages")
      .then(r => r.json())
      .then((data: LocaleLanguage[]) => { localeLanguagesCache = data; return data; })
      .catch(() => []);
  }
  return localeLanguagesPromise;
}

// Shared "Translate" affordance behind every Post/Article/Comment/Story
// translation action (useContentTranslation). Always visible once there is
// translatable content — no Settings trip required first. When the hook
// can't infer a target language from Settings or the browser (`needsLanguage`),
// tapping it opens a small inline picker instead of translating straight away;
// whatever is picked there becomes the standing preference for next time too.
export function TranslateControl({
  needsLanguage,
  showTranslated,
  state,
  handleTranslate,
  toggleOriginal,
  className = "text-xs text-muted hover:text-muted-strong transition-colors",
  variant = "light",
}: {
  needsLanguage: boolean;
  showTranslated: boolean;
  state: "idle" | "loading" | "done";
  handleTranslate: (langCode?: string) => void;
  toggleOriginal: () => void;
  className?: string;
  variant?: "light" | "dark";
}) {
  const [open, setOpen] = useState(false);
  const [languages, setLanguages] = useState<LocaleLanguage[]>(localeLanguagesCache ?? []);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || languages.length > 0) return;
    loadLocaleLanguages().then(setLanguages);
  }, [open, languages.length]);

  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  if (showTranslated) {
    return <button onClick={toggleOriginal} className={className}>Show original</button>;
  }

  const dark = variant === "dark";

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => (needsLanguage ? setOpen(v => !v) : handleTranslate())}
        disabled={state === "loading"}
        className={className}
      >
        {state === "loading" ? "Translating…" : "Translate"}
      </button>
      {open && (
        <div
          className={`absolute z-30 bottom-full mb-1 left-0 w-48 max-h-56 overflow-y-auto rounded-xl border shadow-[0_4px_20px_rgba(0,0,0,0.12)] ${
            dark ? "bg-[#1a1a1a] border-white/10" : "bg-background border-border"
          }`}
        >
          {languages.length === 0 ? (
            <div className={`px-3 py-2.5 text-xs ${dark ? "text-white/60" : "text-muted"}`}>Loading…</div>
          ) : (
            languages.map(lang => (
              <button
                key={lang.code}
                type="button"
                onMouseDown={() => { setOpen(false); handleTranslate(lang.code); }}
                className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                  dark ? "text-white/90 hover:bg-white/10" : "text-foreground hover:bg-surface-raised"
                }`}
              >
                {lang.name}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// Single row in a comment list — used by both the feed's PostCard and the
// profile page's ProfilePostCard, which previously each kept their own
// byte-for-byte copy of this markup, and now also by Shorts comments.
// Centralizing it here means Comment translation (via the shared
// useContentTranslation hook) only had to be wired up once instead of thrice.
export function CommentRow({
  comment,
  currentUserId,
  userTz,
  onDelete,
  onReply,
  onLike,
  isReply = false,
}: {
  comment: { id: number; text: string; userId: number; name: string; avatar: string | null; verified?: boolean; createdAt: string; likes?: number; liked?: boolean };
  currentUserId: number | null;
  userTz: string;
  onDelete: (commentId: number) => void;
  onReply?: (commentId: number) => void;
  /** Shows the heart. Left out where comments can't be hearted (Shorts). */
  onLike?: (commentId: number) => void;
  isReply?: boolean;
}) {
  const { translated, showTranslated, isTranslatable, needsLanguage, state, handleTranslate, toggleOriginal, isRtl } = useContentTranslation(
    "comment",
    comment.id,
    { content: comment.text }
  );
  const displayText = showTranslated ? translated?.content ?? comment.text : comment.text;

  return (
    <div className={`flex items-start gap-2 group/comment ${isReply ? "ml-8" : ""}`}>
      <Avatar src={comment.avatar} name={comment.name} alt={comment.name} size={isReply ? 20 : 24} className="ring-1 ring-border" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-medium text-foreground">{comment.name}</span>
          {comment.verified && <VerifiedBadge className="scale-75" />}
          <span className="text-[10px] text-muted">{formatDate(comment.createdAt, userTz)}</span>
          {comment.userId === currentUserId && (
            <button
              onClick={() => onDelete(comment.id)}
              className="opacity-0 group-hover/comment:opacity-100 transition-opacity ml-auto text-muted hover:text-accent"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <p className="text-xs text-body mt-0.5" dir={isRtl ? "rtl" : undefined}>{displayText}</p>
        <div className="flex items-center gap-3 mt-0.5">
          {isTranslatable && (
            <TranslateControl
              needsLanguage={needsLanguage}
              showTranslated={showTranslated}
              state={state}
              handleTranslate={handleTranslate}
              toggleOriginal={toggleOriginal}
              className="text-[10px] text-muted hover:text-muted-strong transition-colors disabled:opacity-60"
            />
          )}
          {onReply && (
            <button
              onClick={() => onReply(comment.id)}
              className="text-[10px] text-muted hover:text-muted-strong font-medium transition-colors"
            >
              Reply
            </button>
          )}
          {onLike && (
            <button
              onClick={() => onLike(comment.id)}
              aria-label={comment.liked ? "Remove heart" : "Heart this comment"}
              aria-pressed={comment.liked ?? false}
              data-testid="comment-heart"
              className={`ml-auto flex items-center gap-1 text-[10px] font-medium transition-colors ${comment.liked ? "text-accent" : "text-muted hover:text-muted-strong"}`}
            >
              <Heart className={`w-3 h-3 ${comment.liked ? "fill-current" : ""}`} />
              {(comment.likes ?? 0) > 0 && <span>{comment.likes}</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// Wraps CommentRow with Instagram-style one-level reply threading: a
// "View N replies" expand/collapse toggle, the nested reply rows, and a
// per-comment reply composer. All data comes from useComments (shared by
// Posts and Shorts) — this component only renders it.
export function CommentThread({
  comment,
  currentUserId,
  userTz,
  replyState,
  onDelete,
  onToggleReplies,
  onLoadMoreReplies,
  onSubmitReply,
  onLike,
}: {
  comment: CommentItem;
  currentUserId: number | null;
  userTz: string;
  replyState?: { items: CommentItem[]; hasMore: boolean; loading: boolean; expanded: boolean };
  onDelete: (commentId: number, parentId?: number) => void;
  onToggleReplies: (parentId: number) => void;
  onLoadMoreReplies: (parentId: number) => void;
  onSubmitReply: (parentId: number, text: string) => Promise<any>;
  /** Hearts a comment or reply. Omit it and no heart is shown. */
  onLike?: (commentId: number) => void;
}) {
  const [showReplyInput, setShowReplyInput] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [postingReply, setPostingReply] = useState(false);

  const replyCount = comment.replyCount ?? 0;
  const expanded = replyState?.expanded ?? false;

  const submitReply = async () => {
    if (!replyText.trim() || postingReply) return;
    setPostingReply(true);
    try {
      await onSubmitReply(comment.id, replyText.trim());
      setReplyText("");
      setShowReplyInput(false);
    } catch { }
    setPostingReply(false);
  };

  return (
    <div>
      <CommentRow
        comment={comment}
        currentUserId={currentUserId}
        userTz={userTz}
        onDelete={() => onDelete(comment.id)}
        onReply={() => setShowReplyInput((v) => !v)}
        onLike={onLike}
      />

      {(replyCount > 0 || expanded) && (
        <button
          onClick={() => onToggleReplies(comment.id)}
          className="ml-8 mt-1 flex items-center gap-1 text-[10px] text-muted hover:text-foreground font-medium transition-colors"
        >
          <ChevronDown className={`w-3 h-3 transition-transform ${expanded ? "rotate-180" : ""}`} />
          {expanded ? "Hide replies" : `View ${replyCount} ${replyCount === 1 ? "reply" : "replies"}`}
        </button>
      )}

      {expanded && (
        <div className="mt-1.5 space-y-1.5">
          {replyState?.loading && replyState.items.length === 0 ? (
            <div className="ml-8 flex items-center py-1"><Loader2 className="w-3 h-3 animate-spin text-muted" /></div>
          ) : (
            replyState?.items.map((reply) => (
              <CommentRow
                key={reply.id}
                comment={reply}
                currentUserId={currentUserId}
                userTz={userTz}
                onDelete={() => onDelete(reply.id, comment.id)}
                onReply={() => setShowReplyInput(true)}
                onLike={onLike}
                isReply
              />
            ))
          )}
          {replyState?.hasMore && (
            <button
              onClick={() => onLoadMoreReplies(comment.id)}
              disabled={replyState.loading}
              className="ml-8 text-[10px] text-muted hover:text-foreground transition-colors disabled:opacity-50"
            >
              {replyState.loading ? "Loading…" : "View more replies"}
            </button>
          )}
        </div>
      )}

      {showReplyInput && (
        <div className="ml-8 mt-1.5 flex items-center gap-1.5 bg-card rounded-full px-3 py-1.5">
          <input
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") submitReply(); if (e.key === "Escape") setShowReplyInput(false); }}
            placeholder={`Reply to ${comment.name}...`}
            autoFocus
            className="flex-1 bg-transparent text-xs outline-none text-body placeholder:text-muted min-w-0"
          />
          <button onClick={submitReply} disabled={!replyText.trim() || postingReply} className="text-accent disabled:text-muted transition-colors flex-shrink-0">
            {postingReply ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
          </button>
        </div>
      )}
    </div>
  );
}

export function ReadButton({ onRead, postId }: { onRead: (postId: number) => void; postId: number }) {

  const handleReadClick = (e: React.MouseEvent) => {

    e.stopPropagation(); // Prevent card click

    // Allow all users to read without authentication

    onRead(postId);

  };



  return (

    <span

      onClick={handleReadClick}

      className="px-3 py-1 bg-accent-strong text-white text-xs font-medium rounded-full cursor-pointer hover:bg-accent-strong-hover transition-colors"

    >

      Read

    </span>

  );

}



export function SaveBookmarkButton({ postId, initialSaved = false, savedPostIds, onSaveChange, popupPosition = "bottom" }: { postId: number; initialSaved?: boolean; savedPostIds?: Set<number>; onSaveChange?: (postId: number, isSaved: boolean) => void; popupPosition?: "top" | "bottom" }) {
  const { currentUserId, openAuthModal, requireGuestAuth } = useContext(AuthContext);


  // Call ALL hooks before any conditional logic to follow Rules of Hooks

  const [saved, setSaved] = useState(initialSaved);

  const [showPopup, setShowPopup] = useState(false);

  const [collections, setCollections] = useState<any[]>([]);

  const [newName, setNewName] = useState("");

  const [creating, setCreating] = useState(false);

  const [search, setSearch] = useState("");

  const popupRef = useRef<HTMLDivElement>(null);

  const [showCreate, setShowCreate] = useState(false);


  useEffect(() => {

    // Determine initial saved state

    const isInitiallySaved = savedPostIds ? savedPostIds.has(postId) : initialSaved;

    setSaved(isInitiallySaved);

  }, [initialSaved, savedPostIds, postId]);


  useEffect(() => {

    if (!showPopup) return;

    const close = (e: MouseEvent) => {

      // Don't close if clicking inside the popup

      if (popupRef.current && popupRef.current.contains(e.target as Node)) return;

      // Don't close if we're in the middle of creating a folder

      if (showCreate) return;

      setShowPopup(false);

    };

    setTimeout(() => document.addEventListener("click", close), 100);

    return () => document.removeEventListener("click", close);

  }, [showPopup, showCreate]);


  const openPopup = () => {

    // Check if user is authenticated

    if (!currentUserId) {

      requireGuestAuth("save", openPopup);

      return;

    }



    if (saved) {

      setSaved(false);

      onSaveChange?.(postId, false);

      api.unsavePost(postId).then((response) => {

        // Notify other components that data has been unsaved

        window.dispatchEvent(new Event("albiz-post-saved"));
        showToast("Post removed from saved");
      }).catch(() => {

        // UX-38: this used to be "handle error silently", which left the post
        // looking unsaved while it was still saved. Put it back and say so.
        setSaved(true);
        onSaveChange?.(postId, true);
        showToast("Could not remove this from saved");

      });

      return;

    }

    api.getCollections().then(response => {

      if (response.success && Array.isArray(response.collections)) {

        setCollections(response.collections);

      } else {

        setCollections([]);

      }

    }).catch((error) => {

      // If we get a 401 error, it means authentication failed

      if (error.message && error.message.includes("401")) {

        // Open auth modal for user to sign in

        openAuthModal("signin", "save");

        setShowPopup(false);

      }

      setCollections([]);

    });

    setShowPopup(true);

  };



  const saveToCollection = (collectionId?: number) => {

    setSaved(true);

    setShowPopup(false);

    onSaveChange?.(postId, true);

    api.savePost(postId, collectionId).then((response) => {

      // Notify other components that data has been saved

      window.dispatchEvent(new Event("albiz-post-saved"));
      showToast("Post saved");
    }).catch((error) => {

      // If we get a 401 error, it means authentication failed
      // UX-38: errors now carry the HTTP status, so match on that first — the
      // message is the server's own text and no longer contains "401".

      if (error?.status === 401 || (error.message && error.message.includes("401"))) {

        // Open auth modal for user to sign in

        openAuthModal("signin", "save");

        // Revert the saved state

        setSaved(false);

        onSaveChange?.(postId, false);

      } else if (error.message && error.message.includes("Post already saved")) {

        // Post is already saved - this is fine, just show it as saved

        // Don't revert the saved state, keep it as saved

        window.dispatchEvent(new Event("albiz-post-saved"));

      } else {

        // Other errors - revert the saved state

        setSaved(false);

        onSaveChange?.(postId, false);

        showToast("Could not save this post");

      }

    });

  };



  const createCollection = async () => {

    setCreating(true);

    try {

      const response = await api.createCollection(newName);

      setCollections(prev => [...prev, response.collection]);

      setNewName("");

      setShowCreate(false);

    } catch (error) {

      console.error("SaveBookmarkButton - Failed to create collection:", error);

    } finally {

      setCreating(false);

    }

  };



  const createAndSave = async (): Promise<void> => {

    if (!newName.trim()) return;



    setCreating(true);

    try {

      // First create the collection

      const response = await api.createCollection(newName);



      if (response.success && response.collection) {

        // Then save the post to the new collection

        const newCollectionId = response.collection.id;



        const saveResponse = await api.savePost(postId, newCollectionId);



        // Update UI state

        setCollections(prev => [...prev, response.collection]);

        setSaved(true);

        setShowPopup(false);

        setShowCreate(false);

        setNewName("");

        onSaveChange?.(postId, true);



        // Notify other components

        window.dispatchEvent(new Event("albiz-post-saved"));
        showToast("Post saved");
      }

    } catch (error) {

      console.error("Failed to create and save:", error);

    } finally {

      setCreating(false);

    }

  };



  return (

    <div className="relative" ref={popupRef}>

      <button onClick={openPopup} className={`transition-all p-2 rounded-lg ${saved ? "text-accent bg-[#FFF5F5]" : "text-muted hover:text-muted-strong hover:bg-card"}`}>
        <Bookmark className={`w-4 h-4 ${saved ? "fill-accent" : ""}`} />
      </button>



      {showPopup && (

        <div

          className={`absolute right-0 sm:right-0 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.14)] border border-border w-52 sm:w-60 z-30 overflow-hidden ${popupPosition === "top" ? "top-full mt-2" : "bottom-8"}`}

          onClick={e => e.stopPropagation()}

        >

          {!currentUserId ? (

            <div className="p-4 flex flex-col items-center text-center gap-3">

              <Bookmark className="w-8 h-8 text-accent bg-[#FFF5F5] p-1.5 rounded-full" />

              <p className="text-xs text-body font-medium leading-normal">

                To get this feature, sign up for an account.

              </p>

              <button

                onClick={() => {

                  setShowPopup(false);

                  openAuthModal("signup", "save");

                }}

                className="w-full py-2 rounded-lg bg-accent-strong text-white text-xs font-semibold hover:bg-accent-strong-hover transition-colors cursor-pointer"

              >

                Sign up

              </button>

            </div>

          ) : (

            <>

              {/* Search */}

              {collections.length > 3 && (

                <div className="px-3 py-2 border-b border-subtle">

                  <div className="flex items-center gap-1.5 bg-card rounded-lg px-2 py-1">

                    <Search className="w-3 h-3 text-muted" />

                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search folders..." className="flex-1 text-xs outline-none bg-transparent text-foreground placeholder:text-muted" autoFocus />

                  </div>

                </div>

              )}



              <div

                className="max-h-[200px] bookmark-scrollbar"

                style={{

                  overflowY: 'scroll',

                  overflowX: 'hidden',

                  maxHeight: '200px',

                  scrollbarWidth: 'thin',

                  scrollbarColor: '#d5d5d5 #f5f5f5'

                }}

              >

                <button onClick={() => saveToCollection()} className="w-full text-left px-3 py-2.5 text-xs text-body hover:bg-surface-raised flex items-center gap-2 transition-colors border-b border-subtle sticky top-0 bg-background z-10">

                  <Bookmark className="w-3.5 h-3.5 text-muted" /> Quick Save

                </button>



                {collections.filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase())).map(c => (

                  <button key={c.id} onClick={() => saveToCollection(c.id)} className="w-full text-left px-3 py-2.5 text-xs text-body hover:bg-surface-raised flex items-center justify-between transition-colors border-b border-card last:border-b-0">

                    <span className="truncate">{c.name}</span>

                    <span className="text-[10px] text-muted flex-shrink-0 ml-2">{c.count || 0}</span>

                  </button>

                ))}



                {collections.filter(c => !search || c.name.toLowerCase().includes(search.toLowerCase())).length === 0 && (

                  <div className="text-center py-4 text-xs text-muted">

                    No folders found

                  </div>

                )}

              </div>



              {/* Create new */}

              <div className="border-t border-subtle px-3 py-2">

                {showCreate ? (

                  <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>

                    <input value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") createAndSave(); if (e.key === "Escape") setShowCreate(false); }} placeholder="Folder name..." className="flex-1 text-xs outline-none bg-transparent text-foreground placeholder:text-muted" autoFocus />

                    <button onClick={(e) => { e.stopPropagation(); createAndSave(); }} disabled={!newName.trim() || creating} className="text-accent disabled:text-muted text-xs font-medium">{creating ? "..." : "Save"}</button>

                  </div>

                ) : (

                  <button onClick={(e) => { e.stopPropagation(); setShowCreate(true); }} className="w-full text-left text-xs text-accent font-medium flex items-center gap-1.5 hover:underline">

                    <FolderPlus className="w-3.5 h-3.5" /> New folder

                  </button>

                )}

              </div>

            </>

          )}

        </div>

      )}

    </div>

  );

}



export function AlbizLogo({ size = 40 }: { size?: number }) {

  return (

    <svg width={size} height={size * (104 / 121)} viewBox="0 0 121 104" fill="none">

      <path d="M71.9121 20.311L59.8833 0L9.15527e-05 103.861H23.2838L71.9121 20.311Z" fill="#FF4444" />

      <path d="M96.0998 62.0821L83.9408 41.9091L47.9848 103.861H71.9121L96.0998 62.0821Z" fill="#FF4444" />

      <path d="M120.15 103.861L108.381 83.2972L96.0998 103.861H120.15Z" fill="#FF4444" />

      <path d="M108.058 83.3157L96.1438 62.4531L84.0538 83.3157L96.1438 103.795L108.058 83.3157Z" fill="#AF1212" />

      <path d="M47.661 62.4531L60.0422 83.3157L47.661 103.795L35.7549 82.5496L47.661 62.4531Z" fill="#AF1212" />

    </svg>

  );

}



export function VerifiedBadge({ className = "", isBlue = false }: { className?: string; isBlue?: boolean }) {
  const color = isBlue ? "#3B82F6" : "#F44444";
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <Circle className={`w-3.5 h-3.5 fill-[${color}] text-[${color}]`} style={{ fill: color, color: color }} />
      <Check className="w-2 h-2 text-white absolute" strokeWidth={3} />
    </span>
  );
}



export function Sparkline({ data, color = "#F44444", width = 80, height = 30 }: { data: number[]; color?: string; width?: number; height?: number }) {

  const max = Math.max(...data);

  const min = Math.min(...data);

  const range = max - min || 1;

  const points = data.map((v, i) => {

    const x = (i / (data.length - 1)) * width;

    const y = height - ((v - min) / range) * height;

    return `${x},${y}`;

  }).join(" ");

  return (

    <svg width={width} height={height} className="flex-shrink-0">

      <polyline fill="none" stroke={color} strokeWidth="1.5" points={points} />

    </svg>

  );

}



// `full` is the "View all" page (/explore/suggested): the whole list, no heading, followed people stay visible.
export function SuggestedProfiles({ pathname: propPathname, full = false }: { pathname?: string; full?: boolean } = {}) {
  const hookPathname = usePathname();
  const pathname = propPathname || hookPathname;

  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hiddenIds, setHiddenIds] = useState<Set<number>>(new Set());

  const { following, toggleFollow } = useContext(FollowingContext);
  const { requireGuestAuth } = useContext(AuthContext);

  useEffect(() => {
    setLoading(true);
    fetch("/api/users/suggested?limit=20")
      .then(r => r.json())
      .then(data => setSuggestions(Array.isArray(data) ? data : []))
      .catch(() => setSuggestions([]))
      .finally(() => setLoading(false));
  }, []);

  const handleFollow = (userId: number) => {
    requireGuestAuth("follow", () => {
      toggleFollow(userId);
      if (!full) setTimeout(() => setHiddenIds(prev => new Set([...prev, userId])), 800);
    });
  };

  const visible = full ? suggestions : suggestions.filter(u => !hiddenIds.has(u.id) && !following.has(u.id)).slice(0, 5);

  // The sidebar copy would only repeat the page's own list.
  if (!full && hookPathname === "/explore/suggested") return null;
  if (!loading && visible.length === 0) {
    return full ? <p className="py-10 text-center text-sm text-muted">No suggestions right now. Follow a few people or pick some topics and check back.</p> : null;
  }

  return (
    <div className="mb-5">
      {!full && (
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold text-foreground">Suggested Profiles</span>
          <Link href="/explore/suggested" className="text-xs text-muted hover:text-muted-strong transition-colors">View all</Link>
        </div>
      )}

      <div className="space-y-0.5">
        {loading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 py-2.5 animate-pulse">
              <div className="w-10 h-10 rounded-full bg-card-hover flex-shrink-0" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="h-3 w-24 bg-card-hover rounded" />
                <div className="h-2.5 w-32 bg-card-hover rounded" />
              </div>
              <div className="h-7 w-14 bg-card-hover rounded-full flex-shrink-0" />
            </div>
          ))
        ) : (
          visible.map(user => {
            const isFollowing = following.has(user.id);
            return (
              <div key={user.id} className="flex items-center gap-3 py-2.5 rounded-lg hover:bg-surface-raised transition-colors -mx-1 px-1">
                <Link
                  href={`/${user.handle}?from=${encodeURIComponent(pathname || '/')}`}
                  className="flex items-center gap-3 flex-1 min-w-0"
                >
                  <Avatar src={user.avatar} name={user.name} alt={user.name} size={40} className={user.hasStory ? "ring-2 ring-accent ring-offset-1 ring-offset-white" : "ring-1 ring-border"} />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1">
                      <span className="font-medium text-sm truncate text-foreground">{user.name}</span>
                      {user.verified && <VerifiedBadge className="scale-75 flex-shrink-0" />}
                    </div>
                    {user.reason ? (
                      <span className="text-[11px] text-muted truncate block">{user.reason}</span>
                    ) : (
                      <span className="text-[11px] text-muted truncate block">{user.title}</span>
                    )}
                  </div>
                </Link>

                <button
                  onClick={() => handleFollow(user.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all flex-shrink-0 ${isFollowing
                    ? "bg-card text-muted-strong border border-border"
                    : "bg-accent-strong text-white hover:bg-accent-strong-hover"
                    }`}
                >
                  {isFollowing ? "Following" : "Follow"}
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function RecentStories() {
  const { setShowStoryViewer, setStoryViewingUserId, hasActiveStory, setShowStoryCreator, setAdStory } = useContext(StoryContext);
  const { following } = useContext(FollowingContext);
  const { currentUserId, userRole, userProfile } = useContext(AuthContext);
  const [storyAd, setStoryAd] = useState<any>(null);
  const [adPositionOffset, setAdPositionOffset] = useState(0);

  useEffect(() => {
    fetch("/api/ads/serve?placement=Stories")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.ads?.[0]) setStoryAd(d.ads[0]); })
      .catch(() => { });
  }, []);

  // Shift ad position every 5 s so it cycles through the middle area
  useEffect(() => {
    if (!storyAd) return;
    const t = setInterval(() => setAdPositionOffset(p => (p + 1) % 3), 5000);
    return () => clearInterval(t);
  }, [storyAd]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [dbStoryUsers, setDbStoryUsers] = useState<any[]>([]);
  const [serverOrdered, setServerOrdered] = useState(false);
  const [isHovering, setIsHovering] = useState(false);

  // Handle mouse wheel horizontal scrolling
  const handleWheel = (e: React.WheelEvent) => {
    if (!isHovering) return;

    const scrollContainer = scrollRef.current as HTMLDivElement | null;
    if (!scrollContainer) return;

    // Always prevent default and stop propagation when hovering
    e.preventDefault();
    e.stopPropagation();

    if (e.deltaY !== 0) {
      // Only horizontal scrolling
      scrollContainer.scrollLeft += e.deltaY * 2;
    }

    return false;
  };

  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";

  // Fetch real stories from DB to know which users actually have stories
  useEffect(() => {
    api.getStories(undefined, "published").then((data: any) => {
      const storyUsersList: any[] = [];
      for (const su of (data.storyUsers || [])) {
        if (su.stories.length > 0) {
          // Find the most recent story timestamp
          const mostRecentStory = su.stories.reduce((latest: any, story: any) => {
            return new Date(story.createdAt) > new Date(latest.createdAt) ? story : latest;
          }, su.stories[0]);
          storyUsersList.push({
            ...su.user,
            storyCount: su.stories.length,
            mostRecentStoryTime: new Date(mostRecentStory.createdAt).getTime()
          });
        }
      }
      setServerOrdered(!!data.ordered);
      setDbStoryUsers(storyUsersList);
    }).catch(() => { });
  }, [hasActiveStory]); // re-fetch when hasActiveStory changes (after posting/deleting)

  // Use DB story users only - no fallback to mock data
  const storyUsers = dbStoryUsers
    .filter((u: any) => u.id !== currentUserId)
    .sort((a: any, b: any) => {
      if (serverOrdered) return 0; // server already ordered the row (stable sort keeps it)
      // Primary sort: most recent story first (descending)
      const timeDiff = (b.mostRecentStoryTime || 0) - (a.mostRecentStoryTime || 0);
      if (timeDiff !== 0) return timeDiff;
      // Secondary sort: followed users first
      const aFollowed = following.has(a.id) ? 1 : 0;
      const bFollowed = following.has(b.id) ? 1 : 0;
      return bFollowed - aFollowed;
    });


  // Global wheel event handler for better event capture
  useEffect(() => {
    const handleGlobalWheel = (e: WheelEvent) => {
      if (!isHovering) return;

      const scrollContainer = scrollRef.current as HTMLDivElement | null;
      if (!scrollContainer) return;

      e.preventDefault();
      e.stopPropagation();

      if (e.deltaY !== 0) {
        scrollContainer.scrollLeft += e.deltaY * 2;
      }

      return false;
    };

    if (isHovering) {
      document.addEventListener('wheel', handleGlobalWheel, { passive: false, capture: true });
    }

    return () => {
      document.removeEventListener('wheel', handleGlobalWheel, { capture: true });
    };
  }, [isHovering]);

  // Hide section if no stories and user can't post
  if (!isCircle && storyUsers.length === 0) return null;

  return (
    <div className="mb-5 pb-2">
      <h3 className="text-sm font-semibold text-foreground mb-3">Stories</h3>
      <div className="relative">
        <div
          ref={scrollRef}
          onWheel={handleWheel}
          onMouseEnter={() => setIsHovering(true)}
          onMouseLeave={() => setIsHovering(false)}
          className="flex gap-3 overflow-x-auto scrollbar-hide py-1 scroll-smooth touch-pan-x"
          style={{
            scrollbarWidth: "none",
            msOverflowStyle: "none",
            paddingRight: "20px",
            maskImage: "linear-gradient(to right, black 85%, transparent 100%)",
            WebkitMaskImage: "linear-gradient(to right, black 85%, transparent 100%)"
          }}
        >
          {/* Your Story / Add Story — first item for Circle users */}
          {isCircle && (
            hasActiveStory ? (
              <div className="flex flex-col items-center gap-1 flex-shrink-0 group">
                <div
                  onClick={() => { setStoryViewingUserId(currentUserId); setShowStoryViewer(true); }}
                  className="relative w-[48px] h-[48px] rounded-full p-[2px] bg-gradient-to-tr from-accent via-accent/60 to-accent/30 group-hover:scale-105 transition-transform duration-200 cursor-pointer"
                >
                  <div className="w-full h-full rounded-full overflow-hidden bg-background p-[1px]">
                    <Avatar src={userProfile?.avatar} name={userProfile?.name} alt="Your story" size={46} />
                  </div>
                  <div
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); setShowStoryCreator(true); }}
                    className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-accent-strong rounded-full border-2 border-background flex items-center justify-center text-white hover:bg-accent-strong-hover transition-colors z-10 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={3} />
                  </div>
                </div>
                <span className="text-[10px] text-[#404040] font-medium truncate max-w-[48px]">You</span>
              </div>
            ) : (
              <button
                onClick={() => setShowStoryCreator(true)}
                className="flex flex-col items-center gap-1 flex-shrink-0 cursor-pointer group"
              >
                <div className="w-[48px] h-[48px] rounded-full p-[2px] border border-border group-hover:border-accent transition-colors">
                  <div className="w-full h-full rounded-full overflow-hidden bg-background p-[1px]">
                    <div className="w-full h-full rounded-full bg-card flex items-center justify-center group-hover:bg-surface-raised transition-colors">
                      <Plus className="w-5 h-5 text-muted" />
                    </div>
                  </div>
                </div>
                <span className="text-[10px] text-[#404040] font-medium truncate max-w-[48px]">Add</span>
              </button>
            )
          )}

          {/* Story users with ad injected at middle, position rotates every 5 s */}
          {(() => {
            if (storyUsers.length === 0 && !storyAd) {
              return <div className="py-4"><p className="text-xs text-muted">No stories available</p></div>;
            }
            const mid = Math.max(0, Math.floor(storyUsers.length / 2));
            const insertAt = storyAd ? Math.min(mid + adPositionOffset, storyUsers.length) : -1;
            const allItems: any[] = [];
            storyUsers.forEach((user: any, i: number) => {
              if (i === insertAt) allItems.push({ __isAd: true });
              allItems.push({ __isAd: false, user });
            });
            if (insertAt >= storyUsers.length && storyAd) allItems.push({ __isAd: true });

            return allItems.map((item, idx) =>
              item.__isAd ? (
                <button
                  key="story-ad"
                  onClick={() => setAdStory(storyAd)}
                  className="flex flex-col items-center gap-1 flex-shrink-0 cursor-pointer group"
                >
                  <div className="w-[48px] h-[48px] rounded-full p-[2px] bg-gradient-to-tr from-accent to-accent/40 group-hover:scale-105 transition-transform duration-200">
                    <div className="w-full h-full rounded-full overflow-hidden bg-background p-[1px]">
                      <div className="w-full h-full rounded-full overflow-hidden relative bg-[#1a1a1a]">
                        {storyAd?.image && <Image src={storyAd.image} alt="Ad" fill sizes="48px" className="object-cover" />}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] text-accent font-medium">Ad</span>
                </button>
              ) : (
                <button
                  key={item.user.id}
                  onClick={() => { setStoryViewingUserId(item.user.id); setShowStoryViewer(true); }}
                  className="flex flex-col items-center gap-1 flex-shrink-0 cursor-pointer group"
                >
                  <div className="w-[48px] h-[48px] rounded-full p-[2px] bg-gradient-to-tr from-accent via-accent/60 to-accent/30 group-hover:scale-105 transition-transform duration-200">
                    <div className="w-full h-full rounded-full overflow-hidden bg-background p-[1px]">
                      <Avatar src={item.user.avatar} name={item.user.name} alt={item.user.name} size={46} />
                    </div>
                  </div>
                  <span className="text-[10px] text-[#404040] font-medium truncate max-w-[48px]">{item.user.name.split(' ')[0]}</span>
                </button>
              )
            );
          })()}


        </div>

      </div>

    </div>

  );

}



export function AdCard() {
  const [ad, setAd] = useState<any>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const firedImpression = useRef(false);

  useEffect(() => {
    fetch("/api/ads/serve?placement=Sidebar")
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.ads?.[0]) setAd(d.ads[0]); })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (!ad || !cardRef.current || firedImpression.current) return;
    const el = cardRef.current;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting && !firedImpression.current) {
          firedImpression.current = true;
          fetch("/api/ads/event", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "IMPRESSION", placement: "Sidebar" }),
          }).catch(() => { });
          observer.disconnect();
        }
      }
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ad]);

  const handleClick = () => {
    if (!ad) return;
    fetch("/api/ads/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "CLICK", placement: "Sidebar" }),
    }).catch(() => { });
    if (ad.ctaUrl) window.open(ad.ctaUrl, "_blank", "noopener,noreferrer");
  };

  if (!ad) return null;

  return (
    <div ref={cardRef} onClick={handleClick} className="rounded-2xl overflow-hidden relative flex-1 min-h-[320px] cursor-pointer">
      <div className="absolute top-3 right-3 px-2 py-0.5 bg-black/50 rounded text-xs text-white z-10">Ad</div>
      {ad.image ? (
        <Image src={ad.image} alt={ad.title} fill sizes="(max-width: 1024px) 100vw, 300px" className="object-cover" />
      ) : (
        <div className="w-full h-full bg-[#1a1a1a]" />
      )}
      <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-16">
        <span className="text-white font-semibold text-base block">{ad.sponsor?.name}</span>
        <p className="text-sm text-white mt-1 line-clamp-3">{ad.title}</p>
        {ad.ctaText && (
          <span className="inline-block mt-2 px-3 py-1 bg-white/20 rounded-full text-xs text-white font-medium">{ad.ctaText}</span>
        )}
      </div>
    </div>
  );
}



export function QuickSnapshot() {

  const { userRole } = useContext(AuthContext);

  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";



  if (!isCircle) return null;



  return (

    <div className="mb-5">

      <h2 className="text-sm font-semibold text-foreground mb-3">Quick snapshot</h2>

      <div className="bg-background rounded-xl shadow-[0_1px_3px_rgba(0,0,0,0.08)]">

        <div className="space-y-1">

          {quickSnapshot.map((item: any) => (

            <div key={item.label} className="flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-surface-raised transition-colors">

              <span className="text-xs text-muted-strong">{item.label}</span>

              <span className="text-xs font-semibold text-foreground">{item.value}</span>

            </div>

          ))}

        </div>

      </div>

    </div>

  );

}



export function RightSidebar() {

  return (

    <aside className="hidden xl:flex xl:flex-col xl:w-64 2xl:w-80 overflow-y-auto flex-shrink-0 px-4 2xl:px-6 py-6 border-l border-border bg-background">

      <RecentStories />

      <SuggestedProfiles />

      <div className="flex-1 flex flex-col min-h-0">

        <AdCard />

      </div>

    </aside>

  );

}


// ─── Share sheet ──────────────────────────────────────────────────────────────
// One in-app share surface, extracted so that article, sponsored and
// article-detail cards stop falling back to window.prompt()/alert() when
// neither the native share plugin nor navigator.share is available.
// Rendered as a fixed overlay, so it can sit anywhere in the tree; it stops
// click propagation because several of its callers are themselves clickable
// cards that would otherwise navigate underneath it.
export function ShareSheet({
  url,
  title,
  heading = "Share",
  onClose,
  onShared,
}: {
  url: string;
  title: string;
  heading?: string;
  onClose: () => void;
  onShared?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = `${title} - ${url}`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const openTarget = (target: string) => {
    window.open(target, "_blank", "noopener,noreferrer");
    onShared?.();
    onClose();
  };

  const handleCopy = async () => {
    await copyToClipboard(url);
    setCopied(true);
    showToast("Link copied");
    onShared?.();
    window.setTimeout(onClose, 700);
  };

  const targets = [
    {
      key: "whatsapp",
      label: "WhatsApp",
      icon: <MessageCircle className="w-5 h-5 text-[#25D366]" />,
      href: `https://wa.me/?text=${encodeURIComponent(text)}`,
    },
    {
      key: "twitter",
      label: "Twitter",
      icon: <Share2 className="w-5 h-5 text-[#1DA1F2]" />,
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(url)}`,
    },
    {
      key: "facebook",
      label: "Facebook",
      icon: <Share2 className="w-5 h-5 text-[#4267B2]" />,
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    },
    {
      key: "linkedin",
      label: "LinkedIn",
      icon: <Briefcase className="w-5 h-5 text-[#0077B5]" />,
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`,
    },
    {
      key: "telegram",
      label: "Telegram",
      icon: <Send className="w-5 h-5 text-[#229ED9]" />,
      href: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(title)}`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-4"
      onClick={(e) => e.stopPropagation()}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-sm p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-foreground">{heading}</h3>
          <button
            onClick={onClose}
            aria-label="Close share options"
            className="p-1.5 hover:bg-card rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-muted" />
          </button>
        </div>
        <div className="space-y-2">
          <button
            onClick={handleCopy}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left"
          >
            <LinkIcon className="w-5 h-5 text-muted" />
            <span className="text-sm text-foreground">{copied ? "Copied!" : "Copy link"}</span>
          </button>
          {targets.map((t) => (
            <button
              key={t.key}
              onClick={() => openTarget(t.href)}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-xl border border-border hover:bg-surface-raised transition-colors text-left"
            >
              {t.icon}
              <span className="text-sm text-foreground">{t.label}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
