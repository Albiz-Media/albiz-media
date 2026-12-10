"use client";

/**
 * UI/UX audit UX-16.
 *
 * `/article/[id]` is where every shared link and every search result lands.
 * It had correct OpenGraph, JSON-LD and canonical metadata — and no way to
 * like, save, share or follow, with both calls to action pointing back at "/".
 * This is the engagement layer for that page.
 *
 * It deliberately does not depend on AuthContext: that provider lives in the
 * (main) route group, and this route sits outside it. Viewer state is seeded
 * from the server instead, so there is no unauthenticated flash.
 *
 * Anonymous viewers get a working Share control plus one honest sign-in line,
 * rather than buttons that look enabled and silently do nothing.
 */

import { useState } from "react";
import Link from "next/link";
import { Heart, Bookmark, Share2, Loader2 } from "lucide-react";
import { api } from "@/app/lib/api";
import { showToast, isNative } from "@/app/lib/capacitor";
import { ShareSheet } from "@/app/lib/shared-components";
import { Share as CapacitorShare } from "@capacitor/share";

export function ArticleEngagement({
  postId,
  authorId,
  authorName,
  authorHandle,
  title,
  shareUrl,
  initialLikes,
  initialLiked,
  initialSaved,
  initialFollowing,
  viewerId,
  isOwnArticle,
}: {
  postId: number;
  authorId: number | null;
  authorName: string;
  authorHandle: string | null;
  title: string;
  shareUrl: string;
  initialLikes: number;
  initialLiked: boolean;
  initialSaved: boolean;
  initialFollowing: boolean;
  viewerId: number | null;
  isOwnArticle: boolean;
}) {
  const [liked, setLiked] = useState(initialLiked);
  const [likes, setLikes] = useState(initialLikes);
  const [likeBusy, setLikeBusy] = useState(false);
  const [saved, setSaved] = useState(initialSaved);
  const [saveBusy, setSaveBusy] = useState(false);
  const [following, setFollowing] = useState(initialFollowing);
  const [followBusy, setFollowBusy] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const signedIn = viewerId !== null;

  const persistShare = () => {
    fetch(`/api/posts/${postId}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: viewerId }),
    }).catch(() => { });
  };

  const handleLike = async () => {
    if (likeBusy) return;
    const next = !liked;
    setLikeBusy(true);
    // Optimistic, but rolled back on failure — a silent no-op would tell the
    // reader their like landed when it did not.
    setLiked(next);
    setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      const res = await api.likePost(postId, next ? "like" : "unlike");
      if (res?.error) throw new Error(res.error);
      if (res?.skipped === "own_content") {
        setLiked(false);
        setLikes(initialLikes);
      }
    } catch {
      setLiked(!next);
      setLikes((n) => Math.max(0, n + (next ? -1 : 1)));
      showToast("Could not update your like");
    } finally {
      setLikeBusy(false);
    }
  };

  const handleSave = async () => {
    if (saveBusy) return;
    const next = !saved;
    setSaveBusy(true);
    setSaved(next);
    try {
      const res = next ? await api.savePost(postId) : await api.unsavePost(postId);
      if (res?.error) throw new Error(res.error);
      showToast(next ? "Article saved" : "Removed from saved");
    } catch {
      setSaved(!next);
      showToast("Could not update your saved articles");
    } finally {
      setSaveBusy(false);
    }
  };

  const handleFollow = async () => {
    if (followBusy || !viewerId || !authorId) return;
    const next = !following;
    setFollowBusy(true);
    setFollowing(next);
    try {
      if (next) await api.follow(viewerId, authorId);
      else await api.unfollow(viewerId, authorId);
      showToast(next ? `Following ${authorName}` : `Unfollowed ${authorName}`);
    } catch {
      setFollowing(!next);
      showToast("Could not update who you follow");
    } finally {
      setFollowBusy(false);
    }
  };

  const handleShare = async () => {
    const text = `${title} - ${shareUrl}`;
    if (isNative) {
      try {
        await CapacitorShare.share({ title, text, url: shareUrl });
        persistShare();
        showToast("Article shared");
        return;
      } catch {
        // fall through to the in-app sheet
      }
    } else if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title, text, url: shareUrl });
        persistShare();
        return;
      } catch {
        // user dismissed, or the browser refused — fall through
      }
    }
    setShowShare(true);
  };

  const pill = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-full text-sm font-medium transition-colors";

  return (
    <div className="mt-10 pt-6 border-t border-subtle">
      <div className="flex flex-wrap items-center gap-2.5">
        {signedIn && (
          <>
            <button
              onClick={handleLike}
              disabled={likeBusy}
              aria-pressed={liked}
              aria-label={liked ? "Unlike this article" : "Like this article"}
              className={`${pill} border disabled:opacity-60 ${liked
                ? "border-accent/40 bg-[#FFF0F0] text-accent-on-tint"
                : "border-border text-muted-strong hover:bg-surface-raised"
                }`}
            >
              <Heart className="w-[18px] h-[18px]" fill={liked ? "currentColor" : "none"} strokeWidth={1.8} />
              <span>{likes > 0 ? likes : "Like"}</span>
            </button>

            <button
              onClick={handleSave}
              disabled={saveBusy}
              aria-pressed={saved}
              aria-label={saved ? "Remove from saved" : "Save this article"}
              className={`${pill} border disabled:opacity-60 ${saved
                ? "border-foreground/15 bg-card text-foreground"
                : "border-border text-muted-strong hover:bg-surface-raised"
                }`}
            >
              <Bookmark className="w-[18px] h-[18px]" fill={saved ? "currentColor" : "none"} strokeWidth={1.8} />
              <span>{saved ? "Saved" : "Save"}</span>
            </button>
          </>
        )}

        <button
          onClick={handleShare}
          aria-label="Share this article"
          className={`${pill} border border-border text-muted-strong hover:bg-surface-raised`}
        >
          <Share2 className="w-[18px] h-[18px]" strokeWidth={1.8} />
          <span>Share</span>
        </button>

        {signedIn && authorId && authorHandle && !isOwnArticle && (
          <button
            onClick={handleFollow}
            disabled={followBusy}
            aria-pressed={following}
            className={`${pill} sm:ml-auto disabled:opacity-60 ${following
              ? "border border-border bg-background text-foreground hover:bg-surface-raised"
              : "bg-accent-strong text-white hover:bg-accent-strong-hover"
              }`}
          >
            {followBusy && <Loader2 className="w-4 h-4 animate-spin" />}
            {following ? "Following" : `Follow ${authorName.split(" ")[0]}`}
          </button>
        )}
      </div>

      {!signedIn && (
        <p className="mt-4 text-sm text-muted-strong">
          <Link href="/" className="font-semibold text-accent-on-tint hover:underline">
            Sign in to Albiz
          </Link>{" "}
          to like and save articles, and to follow {authorName}.
        </p>
      )}

      {showShare && (
        <ShareSheet
          url={shareUrl}
          title={title}
          heading="Share article"
          onClose={() => setShowShare(false)}
          onShared={persistShare}
        />
      )}
    </div>
  );
}
