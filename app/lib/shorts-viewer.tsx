"use client";

import Image from "next/image";
import { useState, useRef, useContext, useEffect } from "react";
import { X, Play, Heart, MessageCircle, Share2, Bookmark, Eye, ChevronUp, ChevronDown, Volume2, VolumeX, ArrowUp, Loader2 } from "lucide-react";
import { AuthContext, type InteractionContext } from "@/app/lib/contexts";
import { VerifiedBadge, CommentThread } from "@/app/lib/shared-components";
import { useComments, type CommentsAdapter } from "@/app/lib/useComments";
import { api } from "@/app/lib/api";
import { track, newId } from "@/app/lib/tracker";
import { isNative, copyToClipboard, showToast } from "@/app/lib/capacitor";
import { Share as CapacitorShare } from "@capacitor/share";
import { getUserTimezone } from "@/app/lib/format-date";

// Shared between the Shorts feed page and the Saved page's Shorts tab —
// kept out of app/(main)/shorts/page.tsx because Next.js only allows a
// page.tsx module to export the reserved route exports (default, metadata, …).

// ─── Helpers ───
export function formatCount(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "k";
  return String(n);
}

export function formatTimeAgo(date: string | null): string {
  if (!date) return "recently";
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `${Math.max(1, mins)}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
}

export function mapShort(s: any) {
  return {
    id: s.id,
    title: s.title,
    thumbnail: s.thumbnailUrl || "",
    videoUrl: s.videoUrl || "",
    duration: null as string | null,
    views: Number(s.views ?? 0),
    likes: Number(s.likes ?? 0),
    comments: Number(s.comments ?? 0),
    liked: Boolean(s.liked),
    saved: Boolean(s.saved),
    timeAgo: formatTimeAgo(s.publishedAt ?? null),
    category: null as string | null,
    country: (s.user?.country ?? "").toLowerCase(),
    creator: {
      name: s.user?.name ?? "Unknown",
      avatar: s.user?.avatar ?? "",
      verified: s.user?.verified ?? false,
    },
  };
}

// ─── Short Video Card ───
export function ShortCard({ short, onClick }: { short: any; onClick: () => void }) {
  return (
    <div
      onClick={onClick}
      className="relative rounded-xl overflow-hidden cursor-pointer group aspect-[9/16] bg-[#1a1a1a]"
    >
      {short.thumbnail ? (
        <Image
          src={short.thumbnail}
          alt={short.title}
          fill
          sizes="(max-width: 768px) 50vw, 25vw"
          className="object-cover group-hover:scale-105 transition-transform duration-300"
        />
      ) : (
        <div className="absolute inset-0 bg-body" />
      )}

      {/* Play overlay */}
      <div className="absolute inset-0 bg-black/10 group-hover:bg-black/20 transition-colors flex items-center justify-center">
        <div className="w-12 h-12 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <Play className="w-5 h-5 text-white ml-0.5" fill="white" />
        </div>
      </div>

      {/* Duration badge */}
      {short.duration && (
        <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-black/60 rounded text-[10px] text-white font-medium">
          {short.duration}
        </div>
      )}

      {/* Bottom info */}
      <div className="absolute bottom-0 left-0 right-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent">
        <p className="text-white text-xs font-medium line-clamp-2 mb-2 leading-snug">{short.title}</p>
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-full overflow-hidden ring-1 ring-white/30 flex-shrink-0">
            {short.creator.avatar ? (
              <Image src={short.creator.avatar} alt={short.creator.name} width={20} height={20} className="object-cover w-full h-full" />
            ) : (
              <div className="w-full h-full bg-[#404040] flex items-center justify-center">
                <span className="text-white text-[11px] font-medium">{short.creator.name.charAt(0)}</span>
              </div>
            )}
          </div>
          <span className="text-white/80 text-[10px] truncate">{short.creator.name}</span>
          {short.creator.verified && <VerifiedBadge className="scale-[0.6]" />}
        </div>
        <div className="flex items-center gap-3 mt-1.5 text-white/60 text-[10px]">
          <span className="flex items-center gap-0.5"><Eye className="w-3 h-3" /> {formatCount(short.views)}</span>
          <span className="flex items-center gap-0.5"><Heart className="w-3 h-3" /> {formatCount(short.likes)}</span>
        </div>
      </div>
    </div>
  );
}

// ─── Full Screen Short Viewer ───
export function ShortViewer({
  short, shorts: allShorts, onClose, onNavigate, onLikeChange, onSaveChange, onViewed, onCommentCountChange,
}: {
  short: any; shorts: any[]; onClose: () => void; onNavigate: (id: number) => void;
  onLikeChange?: (id: number, liked: boolean) => void;
  onSaveChange?: (id: number, saved: boolean) => void;
  onViewed?: (id: number) => void;
  onCommentCountChange?: (id: number, count: number) => void;
}) {
  const { requireGuestAuth, currentUserId } = useContext(AuthContext);
  const [liked, setLiked] = useState(!!short.liked);
  const [saved, setSaved] = useState(!!short.saved);
  const [muted, setMuted] = useState(true);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [commentText, setCommentText] = useState("");
  const [postingComment, setPostingComment] = useState(false);
  const [commentCount, setCommentCount] = useState(short.comments);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Guards against firing a duplicate "view" request for the same short —
  // React (Strict Mode, in dev) can invoke this effect twice per mount, and
  // without this guard that meant two view-count increments per open.
  const viewRecordedForRef = useRef<number | null>(null);

  const commentsAdapter: CommentsAdapter = {
    list: (cursor, limit) => api.getShortComments(short.id, cursor, limit),
    listReplies: (parentId, cursor, limit) => api.getShortCommentReplies(short.id, parentId, cursor, limit),
    add: (text, parentId) => api.addShortComment(short.id, text, parentId),
    remove: (commentId) => api.deleteShortComment(short.id, commentId),
  };
  const commentsThread = useComments(commentsAdapter);

  const currentIndex = allShorts.findIndex((s: any) => s.id === short.id);

  // Reset per-short state when navigating between shorts
  useEffect(() => {
    setProgress(0);
    setPaused(false);
    setLiked(!!short.liked);
    setSaved(!!short.saved);
    setCommentCount(short.comments);
    commentsThread.reset();

    if (viewRecordedForRef.current !== short.id) {
      viewRecordedForRef.current = short.id;
      api.recordShortEvent(short.id, { action: "view" })
        .then((res) => { if (res?.counted) onViewed?.(short.id); })
        .catch(() => {});
    }
  }, [short.id]);

  // Behaviour tracking (no-op unless batch tracking is on): one summary per playback with
  // accumulated PLAYING time. Sent on a heartbeat-free basis: when the user moves on or leaves.
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  useEffect(() => {
    const playbackId = newId();
    let playingMs = 0, last = Date.now();
    const tick = setInterval(() => {
      const now = Date.now();
      if (!pausedRef.current && document.visibilityState === "visible") playingMs += now - last;
      last = now;
    }, 500);
    return () => {
      clearInterval(tick);
      const dur = Math.round((videoRef.current?.duration || 0) * 1000);
      const ms = Math.round(playingMs);
      if (ms < 300) return;
      const pct = dur > 0 ? ms / dur : 0;
      const action = pct >= 0.9 ? "complete" : ms < 2000 && pct < 0.25 ? "skip" : "watch";
      track({ type: "video_playback", shortId: short.id, playbackId, action, watchedMs: ms, durationMs: dur, completed: pct >= 0.9 });
    };
  }, [short.id]);

  // Keep the <video> element in sync with play/pause state
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (paused) v.pause();
    else v.play().catch(() => {});
  }, [paused, short.id]);

  // Keeps the actual <video> element's muted property in sync with our
  // `muted` state — needed on top of the toggle's own imperative set below
  // because a fresh <video> element is mounted whenever short.id changes
  // (see the `key={short.id}` below), and it must pick up the carried-over
  // mute preference for that new element too.
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted, short.id]);

  const toggleMuted = () => {
    setMuted(m => {
      const next = !m;
      // Set the DOM property synchronously — the `muted` JSX attribute alone
      // is only applied by React when the <video> element is first created,
      // not on every re-render, so relying on it (or a delayed effect) can
      // leave the icon and the actual audio momentarily out of sync.
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  };

  const handleInteraction = (action: () => void, context: InteractionContext = "default") => {
    requireGuestAuth(context, action);
  };

  const toggleLike = () => {
    const next = !liked;
    setLiked(next);
    onLikeChange?.(short.id, next);
    api.likeShort(short.id, next ? "like" : "unlike").catch(() => {
      setLiked(!next);
      onLikeChange?.(short.id, !next);
    });
  };

  const toggleSave = () => {
    const next = !saved;
    setSaved(next);
    onSaveChange?.(short.id, next);
    const call = next ? api.saveShort(short.id) : api.unsaveShort(short.id);
    call.then(() => {
      window.dispatchEvent(new Event("albiz-post-saved"));
      showToast(next ? "Short saved" : "Short removed from saved");
    }).catch(() => {
      // UX-38: rollback was already correct; it just never told the user, and
      // never ran at all before the api client started rejecting.
      setSaved(!next);
      onSaveChange?.(short.id, !next);
      showToast(next ? "Could not save this short" : "Could not remove this from saved");
    });
  };

  const bumpCommentCount = (next: number) => {
    setCommentCount(next);
    onCommentCountChange?.(short.id, next);
  };

  const submitComment = async () => {
    if (!commentText.trim() || postingComment) return;
    setPostingComment(true);
    try {
      const created = await commentsThread.addComment(commentText.trim());
      if (created?.id) bumpCommentCount((commentCount ?? 0) + 1);
      setCommentText("");
    } catch { }
    setPostingComment(false);
  };

  const submitReply = async (parentId: number, text: string) => {
    const created = await commentsThread.addReply(parentId, text);
    if (created?.id) bumpCommentCount((commentCount ?? 0) + 1);
    return created;
  };

  const handleDeleteComment = (commentId: number, parentId?: number) => {
    commentsThread.deleteComment(commentId, parentId).then((res) => {
      if (typeof res?.totalComments === "number") {
        bumpCommentCount(res.totalComments);
      } else {
        const removed = typeof res?.removedCount === "number" ? res.removedCount : 1;
        bumpCommentCount(Math.max(0, (commentCount ?? 0) - removed));
      }
    });
  };

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/shorts?short=${short.id}` : "";
    const title = short.title || "Check out this Short";
    const text = `${title} - ${url}`;
    api.recordShortEvent(short.id, { action: "share" }).catch(() => {});

    if (isNative) {
      try {
        await CapacitorShare.share({ title, text, url });
        showToast("Short shared");
      } catch (err) {
        console.error("Share failed:", err);
      }
      return;
    }
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        console.error("Share failed:", err);
      }
    }
    await copyToClipboard(url);
  };

  const goNext = () => {
    if (currentIndex < allShorts.length - 1) onNavigate(allShorts[currentIndex + 1].id);
  };

  const goPrev = () => {
    if (currentIndex > 0) onNavigate(allShorts[currentIndex - 1].id);
  };

  // ─── UX-25: vertical paging gestures ──────────────────────────────────────
  // The viewer's only pointer navigation was a pair of LEFT/RIGHT chevrons set
  // against a portrait video — the defining gesture of the format was absent.
  //
  // These handlers deliberately drive the same goNext/goPrev the chevrons and
  // arrow keys already use, so navigation stays owned by the parent through
  // onNavigate and nothing about the single-short rendering model changes. In
  // particular the per-short view guard (viewRecordedForRef) is untouched, so
  // paging still records exactly one view per short.
  const SWIPE_THRESHOLD = 55; // px of vertical travel before it counts as paging
  const TAP_SLOP = 10;        // px beyond which a touch is a drag, not a tap
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);
  const wheelLockRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (commentsThread.open) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    didSwipeRef.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    if (!start) return;
    const t = e.touches[0];
    if (Math.abs(t.clientY - start.y) > TAP_SLOP || Math.abs(t.clientX - start.x) > TAP_SLOP) {
      // Marks the gesture as a drag so the tap-to-pause overlay ignores it.
      didSwipeRef.current = true;
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || commentsThread.open) return;
    const t = e.changedTouches[0];
    const dy = t.clientY - start.y;
    const dx = t.clientX - start.x;
    // Vertical intent only. A mostly-horizontal drag is ignored outright so it
    // can never be read as paging — and SwipeablePageContainer already bails
    // out above z-index 50 (this overlay is z-[200]), so the page-level
    // horizontal swipe cannot fire underneath either.
    if (Math.abs(dy) < SWIPE_THRESHOLD || Math.abs(dy) <= Math.abs(dx)) return;
    if (dy < 0) goNext();
    else goPrev();
  };

  // Trackpad / mouse wheel paging for desktop, rate-limited so one flick does
  // not skip several shorts.
  const handleWheel = (e: React.WheelEvent) => {
    if (commentsThread.open || wheelLockRef.current) return;
    if (Math.abs(e.deltaY) < 20) return;
    wheelLockRef.current = true;
    window.setTimeout(() => { wheelLockRef.current = false; }, 450);
    if (e.deltaY > 0) goNext();
    else goPrev();
  };

  const handleSurfaceTap = () => {
    // Swallow the click that ends a swipe, so paging never also toggles pause.
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    setPaused(p => !p);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowDown" || e.key === "ArrowRight") goNext();
      if (e.key === "ArrowUp" || e.key === "ArrowLeft") goPrev();
      if (e.key === " ") { e.preventDefault(); setPaused(p => !p); }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [currentIndex]);

  return (
    <div className="fixed inset-0 z-[200] bg-black flex items-center justify-center">
      {/* Close button. The inset keeps it clear of a notch now that the video
          goes full-bleed on phones (UX-25); env() is 0 elsewhere. */}
      <button
        onClick={onClose}
        aria-label="Close"
        className="absolute right-4 z-50 p-2 hover:bg-white/10 rounded-full transition-colors"
        style={{ top: "calc(1rem + env(safe-area-inset-top, 0px))" }}
      >
        <X className="w-6 h-6 text-white" />
      </button>

      {/* UX-25: navigation is vertical now, so these moved from left/right to
          top/bottom — a sideways chevron beside a portrait video was telling
          the user the wrong thing. Hidden on phones, where the swipe is the
          expected affordance; kept on sm+ for mouse users alongside the wheel
          and the arrow keys. */}
      <button
        onClick={goPrev}
        disabled={currentIndex === 0}
        aria-label="Previous short"
        className={`hidden sm:flex absolute left-1/2 -translate-x-1/2 top-4 z-30 w-10 h-10 rounded-full items-center justify-center transition-all ${
          currentIndex === 0 ? "opacity-0 pointer-events-none" : "bg-white/15 hover:bg-white/25 backdrop-blur-sm"
        }`}
      >
        <ChevronUp className="w-5 h-5 text-white" />
      </button>
      <button
        onClick={goNext}
        disabled={currentIndex === allShorts.length - 1}
        aria-label="Next short"
        className={`hidden sm:flex absolute left-1/2 -translate-x-1/2 bottom-4 z-30 w-10 h-10 rounded-full items-center justify-center transition-all ${
          currentIndex === allShorts.length - 1 ? "opacity-0 pointer-events-none" : "bg-white/15 hover:bg-white/25 backdrop-blur-sm"
        }`}
      >
        <ChevronDown className="w-5 h-5 text-white" />
      </button>

      {/* Video container.
          UX-25: this was `w-full max-w-sm aspect-[9/16] rounded-xl` at every
          width, so on a phone the video sat letterboxed inside a black field
          instead of filling the screen. It now fills the viewport below sm and
          keeps exactly the previous framed presentation from sm upwards, where
          a full-bleed 9:16 on a desktop monitor would make no sense.
          touch-action: none keeps the browser from competing with the swipe;
          nothing inside this box scrolls (the comments sheet is a sibling). */}
      <div
        className="relative w-full h-full sm:w-auto sm:h-[min(92vh,900px)] sm:aspect-[9/16] sm:rounded-2xl overflow-hidden sm:shadow-2xl sm:shadow-black/50"
        style={{ touchAction: "none" }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
      >
        {/* Progress bar */}
        <div className="absolute top-0 left-0 right-0 z-30 h-0.5 bg-white/20">
          <div className="h-full bg-background transition-all duration-100 ease-linear" style={{ width: `${progress}%` }} />
        </div>

        {/* Video */}
        {short.videoUrl ? (
          <video
            key={short.id}
            ref={videoRef}
            src={short.videoUrl}
            poster={short.thumbnail || undefined}
            muted={muted}
            autoPlay
            playsInline
            preload="auto"
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress((v.currentTime / v.duration) * 100);
            }}
            onEnded={goNext}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : short.thumbnail ? (
          <Image src={short.thumbnail} alt={short.title} fill sizes="(max-width: 768px) 100vw, 400px" className="object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[#1a1a1a]" />
        )}

        {/* Tap to pause/play. Goes through handleSurfaceTap so that the click
            which ends a swipe does not also toggle playback (UX-25). */}
        <button
          onClick={handleSurfaceTap}
          aria-label={paused ? "Play" : "Pause"}
          className="absolute inset-0 z-10"
        >
          {paused && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/20">
              <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Play className="w-7 h-7 text-white ml-1" fill="white" />
              </div>
            </div>
          )}
        </button>

        {/* Top controls — safe-area inset for the same reason as the close button. */}
        <div
          className="absolute left-0 right-0 z-20 flex items-center justify-between px-4 pr-14"
          style={{ top: "calc(1rem + env(safe-area-inset-top, 0px))" }}
        >
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full overflow-hidden ring-2 ring-white/50">
              {short.creator.avatar ? (
                <Image src={short.creator.avatar} alt={short.creator.name} width={32} height={32} className="object-cover w-full h-full" />
              ) : (
                <div className="w-full h-full bg-[#404040] flex items-center justify-center">
                  <span className="text-white text-xs font-medium">{short.creator.name.charAt(0)}</span>
                </div>
              )}
            </div>
            <div>
              <div className="flex items-center gap-1">
                <span className="text-white text-sm font-semibold">{short.creator.name}</span>
                {short.creator.verified && <VerifiedBadge className="scale-75" />}
              </div>
              <span className="text-white/50 text-[10px]">{short.timeAgo}</span>
            </div>
          </div>
          <button
            onClick={(e) => { e.stopPropagation(); toggleMuted(); }}
            className="p-2 hover:bg-white/10 rounded-full transition-colors z-20"
          >
            {muted ? <VolumeX className="w-5 h-5 text-white" /> : <Volume2 className="w-5 h-5 text-white" />}
          </button>
        </div>

        {/* Right side actions */}
        <div className="absolute right-3 bottom-24 z-20 flex flex-col items-center gap-5">
          <button
            onClick={(e) => { e.stopPropagation(); handleInteraction(toggleLike, "like"); }}
            className="flex flex-col items-center gap-1"
          >
            <Heart className={`w-7 h-7 ${liked ? "text-accent fill-accent" : "text-white"}`} />
            <span className="text-white text-[10px]">{formatCount(short.likes)}</span>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleInteraction(commentsThread.toggleOpen, "comment"); }}
            className="flex flex-col items-center gap-1"
          >
            <MessageCircle className="w-7 h-7 text-white" />
            <span className="text-white text-[10px]">{formatCount(commentCount)}</span>
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleInteraction(() => { handleShare(); }); }}
            className="flex flex-col items-center gap-1"
          >
            <Share2 className="w-6 h-6 text-white" />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleInteraction(toggleSave, "save"); }}
            className="flex flex-col items-center gap-1"
          >
            <Bookmark className={`w-6 h-6 ${saved ? "text-accent fill-accent" : "text-white"}`} />
          </button>
        </div>

        {/* Bottom info — padded past the home indicator on full-bleed phones. */}
        <div
          className="absolute bottom-0 left-0 right-14 z-20 p-4 bg-gradient-to-t from-black/70 via-black/30 to-transparent pt-20"
          style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}
        >
          <p className="text-white text-sm font-medium leading-snug mb-2">{short.title}</p>
          <div className="flex items-center gap-2 text-white/50 text-xs">
            <span className="flex items-center gap-1"><Eye className="w-3 h-3" /> {formatCount(short.views)} views</span>
            <span>&middot;</span>
            <span>{short.timeAgo}</span>
          </div>
        </div>
      </div>

      {/* Comments panel — bottom sheet over the video, Instagram-style */}
      {commentsThread.open && (
        <div
          className="absolute inset-0 z-40 flex items-end justify-center"
          onClick={commentsThread.toggleOpen}
        >
          <div
            className="w-full max-w-md max-h-[75vh] bg-background rounded-t-2xl flex flex-col animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-subtle flex-shrink-0">
              <span className="text-sm font-semibold text-foreground">{formatCount(commentCount)} comments</span>
              <button onClick={commentsThread.toggleOpen} className="p-1 hover:bg-card rounded-full transition-colors">
                <X className="w-4 h-4 text-muted" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-[120px]">
              {commentsThread.loading ? (
                <div className="flex justify-center py-4"><Loader2 className="w-4 h-4 animate-spin text-muted" /></div>
              ) : commentsThread.comments.length > 0 ? (
                <>
                  {commentsThread.comments.map((c) => (
                    <CommentThread
                      key={c.id}
                      comment={c}
                      currentUserId={currentUserId}
                      userTz={getUserTimezone()}
                      replyState={commentsThread.replyState[c.id]}
                      onDelete={handleDeleteComment}
                      onToggleReplies={commentsThread.toggleReplies}
                      onLoadMoreReplies={commentsThread.loadMoreReplies}
                      onSubmitReply={submitReply}
                    />
                  ))}
                  {commentsThread.hasMore && (
                    <button
                      onClick={commentsThread.loadMore}
                      disabled={commentsThread.loadingMore}
                      className="w-full text-xs text-muted hover:text-foreground py-1.5 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {commentsThread.loadingMore ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                      {commentsThread.loadingMore ? "Loading…" : "Load more comments"}
                    </button>
                  )}
                </>
              ) : (
                <p className="text-xs text-muted text-center py-4">No comments yet</p>
              )}
            </div>
            <div className="flex items-center gap-2 px-4 py-3 border-t border-subtle flex-shrink-0 keyboard-aware">
              <div className="flex-1 flex items-center gap-1.5 bg-card rounded-full px-3 py-1.5">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") submitComment(); }}
                  placeholder="Add a comment..."
                  className="flex-1 bg-transparent text-xs outline-none text-body placeholder:text-muted"
                />
                <button onClick={submitComment} disabled={!commentText.trim() || postingComment} className="text-accent disabled:text-muted transition-colors">
                  {postingComment ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
