"use client";

import { startVisiblePolling } from "@/app/lib/visible-polling";
import Image from "next/image";
import Link from "next/link";
import { Crown, Hourglass, X, Bell } from "lucide-react";
import { useState, useContext, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { FollowingContext, AuthContext, StoryContext } from "@/app/lib/contexts";
import { VerifiedBadge, RightSidebar } from "@/app/lib/shared-components";
import { api } from "@/app/lib/api";
import { useRealtimeEvents } from "@/app/lib/RealtimeProvider";

type Notification = {
  id: number;
  type: "follow" | "like" | "like_story" | "comment" | "mention" | "circle_welcome" | "circle_pending" | "circle_rejected" | "post_removed" | "new_post" | "new_story" | "message";
  userId: number;
  time: string;
  group: string;
  unread: boolean;
  postPreview?: string;
  postImage?: string;
  postId?: number;
  message?: string;
};

export default function NotificationsPage() {
  const pathname = usePathname();
  const router = useRouter();
  const [filter, setFilter] = useState<"all" | "unread" | "follow" | "like" | "comment" | "circle" | "other" | "posts" | "stories">("all");
  const [notifState, setNotifState] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const { following, toggleFollow } = useContext(FollowingContext);
  const { isSignedIn, openAuthModal, requireGuestAuth, currentUserId, userRole } = useContext(AuthContext);
  const { setShowStoryViewer, setStoryViewingUserId } = useContext(StoryContext);

  const handleFollow = (userId: number) => {
    requireGuestAuth("follow", () => toggleFollow(userId));
  };

  useEffect(() => {
    let cancelled = false;
    if (!isSignedIn || !currentUserId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(false);
    api.getNotifications(currentUserId)
      .then((n) => {
        // The shared API helper returns an error object for authorization
        // failures, so validate response shapes before storing them as lists.
        if (!Array.isArray(n)) throw new Error("Invalid notification response");
        if (!cancelled) setNotifState(n);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [currentUserId, isSignedIn, reloadKey]);

  // Silent background refresh — same fetch as the mount effect above, minus
  // the loading skeleton (this is never the first paint). Without this, the
  // list above was fetched exactly once on mount and never again: a second
  // or newer notification (e.g. another message from someone already shown)
  // sat in the database but never appeared here until you navigated away and
  // back. Mirrors the realtime nudge + poll fallback already used for the
  // nav badge count in app/(main)/layout.tsx, and matches what the rate-limit
  // comment on GET /api/notifications already assumed ("client polls this
  // every 30s") but nothing here actually did.
  const refreshNotifications = useCallback(() => {
    if (!isSignedIn || !currentUserId) return;
    api.getNotifications(currentUserId)
      .then((n) => {
        if (Array.isArray(n)) setNotifState(n);
      })
      .catch(() => { });
  }, [isSignedIn, currentUserId]);

  const refreshRef = useRef(refreshNotifications);
  refreshRef.current = refreshNotifications;
  const notifListDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isConnected: isRealtimeConnected } = useRealtimeEvents(useCallback((event: string) => {
    // "notification:read" keeps this list in sync when another of this
    // user's tabs/devices (or this same tab's own mark-as-read call) changes
    // read state, instead of showing a stale unread dot until the next poll.
    if (event !== "notification:new" && event !== "notification:read" && event !== "connected") return;
    if (notifListDebounceRef.current) clearTimeout(notifListDebounceRef.current);
    notifListDebounceRef.current = setTimeout(() => refreshRef.current(), 150);
  }, []));

  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    const intervalMs = isRealtimeConnected ? 120_000 : 30_000;
    return startVisiblePolling(() => refreshRef.current(), intervalMs);
  }, [isSignedIn, currentUserId, isRealtimeConnected]);

  const markAllRead = async () => {
    setActionError("");
    try {
      const result = await api.markNotificationsRead(undefined, currentUserId);
      if (result?.success === false) throw new Error("Could not update notifications");
      setNotifState(prev => prev.map(n => ({ ...n, unread: false })));
    } catch {
      setActionError("Could not mark notifications as read. Please try again.");
    }
  };

  const markAsRead = async (notifId: number) => {
    setActionError("");
    try {
      const result = await api.markNotificationsRead([notifId], currentUserId);
      if (result?.success === false) throw new Error("Could not update notification");
      setNotifState(prev => prev.map(n => n.id === notifId ? { ...n, unread: false } : n));
    } catch {
      setActionError("Could not mark this notification as read. Please try again.");
    }
  };

  const filtered = (() => {
    if (filter === "unread") return notifState.filter(n => n.unread);
    if (filter === "posts") return notifState.filter(n => n.type === "new_post");
    if (filter === "stories") return notifState.filter(n => n.type === "new_story");
    if (filter === "follow") return notifState.filter(n => n.type === "follow");
    if (filter === "like") return notifState.filter(n => n.type === "like" || n.type === "like_story");
    if (filter === "comment") return notifState.filter(n => n.type === "comment");
    if (filter === "circle") {
      return notifState.filter(n => (n as any).user?.role === "CIRCLE" || n.type === "new_post" || n.type === "new_story");
    }
    if (filter === "other") {
      return notifState.filter(n => !["follow", "like", "like_story", "comment", "new_post", "new_story", "message"].includes(n.type));
    }
    return notifState;
  })();

  // Sort by ID descending (newest first)
  const sorted = [...filtered].sort((a, b) => b.id - a.id);

  // Remove duplicates - group by userId and type, keep only the latest
  const deduplicated = sorted.reduce<typeof sorted>((acc, notif) => {
    const key = `${notif.userId}-${notif.type}`;
    if (!acc.find(n => `${n.userId}-${n.type}` === key)) {
      acc.push(notif);
    }
    return acc;
  }, []);

  const getTimeGroup = (time: string): string => {
    const d = new Date(time);
    if (isNaN(d.getTime())) return "TODAY"; // fallback for legacy relative strings
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
    d.setHours(0, 0, 0, 0);
    if (d.getTime() === today.getTime()) return "TODAY";
    if (d.getTime() === yesterday.getTime()) return "YESTERDAY";
    return "EARLIER";
  };

  const groups = deduplicated.reduce<Record<string, typeof deduplicated>>((acc, n) => {
    const g = getTimeGroup(n.time);
    if (!acc[g]) acc[g] = [];
    acc[g].push(n);
    return acc;
  }, {});

  const groupOrder = ["TODAY", "YESTERDAY", "EARLIER"];

  const formatRelativeTime = (time: string) => {
    const now = new Date();
    const notifTime = new Date(time);
    if (isNaN(notifTime.getTime())) return time; // legacy relative strings — return as-is
    const diffMs = now.getTime() - notifTime.getTime();
    const diffSecs = Math.floor(Math.abs(diffMs) / 1000);
    const diffMins = Math.floor(diffSecs / 60);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);
    const diffMonths = Math.floor(diffDays / 30);
    const diffYears = Math.floor(diffDays / 365);

    if (diffSecs < 60) return `${diffSecs}s ago`;
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 30) return `${diffDays}d ago`;
    if (diffMonths < 12) return `${diffMonths}mo ago`;
    return `${diffYears}y ago`;
  };

  const getNotifText = (n: Notification) => {
    switch (n.type) {
      case "follow": return "started following you";
      case "like": return "liked your post";
      case "like_story": return "liked your story";
      case "comment": return n.message === "replied to your comment" ? "replied to your comment" : "commented on your post";
      case "mention": return n.message === "mentioned you in a comment" ? "mentioned you in a comment" : "mentioned you in a post";
      case "circle_welcome": return "approved your Circle upgrade. Welcome to Circle!";
      case "circle_pending": return "Your application is pending. An admin will check it, please wait for confirmation.";
      case "circle_rejected": return n.message ? `declined your Circle request. Reason: ${n.message}` : "declined your Circle request.";
      case "post_removed": return `Your post "${n.postPreview}" was removed. Reason: ${n.message || "Community guidelines violation"}`;
      case "new_post": return n.postPreview ? `shared a new post — "${n.postPreview}"` : "shared a new post";
      case "new_story": return "added a new story";
      case "message": return n.postPreview ? `sent you a message — "${n.postPreview}"` : "sent you a message";
      // Editorial (article_published/scheduled/unscheduled/approved/etc.),
      // Shorts (short_approved/rejected/published/unpublished), verification,
      // and scheduled-alert notifications aren't individually cased here —
      // this component's type union predates all of them. Rather than
      // guess at copy for each, fall back to the message the backend
      // already writes (every notification this pass creates populates a
      // real one) instead of rendering blank text, which is what every one
      // of these previously did silently.
      default: return n.message || "";
    }
  };

  if (!isSignedIn || !currentUserId) {
    return (
      <main className="flex-1 min-w-0 bg-background flex items-center justify-center p-6">
        <div className="max-w-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-card flex items-center justify-center mx-auto text-muted">
            <Bell className="w-6 h-6 stroke-[1.5]" />
          </div>
          <p className="text-sm text-muted-strong leading-relaxed">Sign in or create an account to stay updated when people interact with your posts and stories.</p>
          <div className="flex flex-col gap-2 pt-2">
            <button onClick={() => openAuthModal("signin")} className="w-full py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer">Sign in</button>
            <button onClick={() => openAuthModal("signup")} className="w-full py-2.5 rounded-xl bg-card text-foreground text-sm font-medium hover:bg-border transition-colors cursor-pointer">Create account</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <>
      <main className="flex-1 min-w-0 bg-background overflow-y-auto">
        <div className="sticky top-0 bg-background z-30 border-b border-[#dbdbdb]">
          <div className="flex items-center justify-between px-4 py-3">
            <h1 className="text-xl font-semibold">Notifications</h1>
            {notifState.some(n => n.unread) && (
              <button onClick={markAllRead} className="text-sm font-medium text-accent hover:text-accent-hover">Mark all as read</button>
            )}
          </div>
          {(userRole === "CIRCLE" || userRole === "NORMAL") && (
            <div className="flex px-4 pb-3 gap-1.5 overflow-x-auto no-scrollbar">
              {(userRole === "NORMAL"
                ? (["all", "unread", "posts", "stories", "other"] as const)
                : (["all", "unread", "follow", "like", "comment", "circle", "other"] as const)
              ).map(f => (
                <button key={f} onClick={() => setFilter(f)} className={`px-2.5 py-1 md:px-3 md:py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors capitalize ${
                  filter === f
                    ? "bg-accent-strong text-white"
                    : "bg-card text-muted-strong hover:bg-card-hover hover:text-foreground border border-border"
                }`}>{f}</button>
              ))}
            </div>
          )}
        </div>
        <div className="pb-6">
          {actionError && (
            <p className="mx-4 mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
              {actionError}
            </p>
          )}
          {loading ? (
            <div className="px-4 pt-2 space-y-2">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 p-3 md:p-4 rounded-xl border border-border animate-pulse">
                  <div className="w-10 h-10 rounded-full bg-card-hover flex-shrink-0" />
                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="h-3.5 bg-card-hover rounded" style={{ width: `${55 + (i % 3) * 15}%` }} />
                    <div className="h-3 bg-card-hover rounded w-16" />
                  </div>
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="mx-4 mt-6 rounded-xl border border-red-200 bg-red-50 p-5 text-center" role="alert">
              <p className="text-sm font-medium text-red-800">Couldn’t load notifications.</p>
              <p className="mt-1 text-xs text-red-700">Check your connection and try again.</p>
              <button
                onClick={() => setReloadKey(key => key + 1)}
                className="mt-3 rounded-lg bg-background px-3 py-2 text-sm font-medium text-red-800 ring-1 ring-red-200 hover:bg-red-100"
              >
                Try again
              </button>
            </div>
          ) : (
            <>
              {groupOrder.map(group => {
                const items = groups[group];
                if (!items || items.length === 0) return null;
                return (
                  <div key={group}>
                    <p className="text-xs font-semibold text-muted uppercase tracking-wider px-4 py-2">{group}</p>
                    <div className="px-4 space-y-2">
                      {items.map(notif => {
                        const isSystemNotif = ["circle_welcome", "circle_pending", "circle_rejected"].includes(notif.type);
                        const user = (notif as any).user;
                        if (!user && !isSystemNotif) return null;
                        const isFollowingUser = user ? following.has(user.id) : false;
                        const canShowFollowButton = userRole === "CIRCLE" && user?.role === "CIRCLE";
                        const handleNotifClick = () => {
                          markAsRead(notif.id);
                          if (notif.type === "new_post" && notif.postId) {
                            router.push(`/#post-${notif.postId}`);
                          } else if (notif.type === "new_story" && user) {
                            setStoryViewingUserId(user.id);
                            setShowStoryViewer(true);
                          } else if (notif.type === "message") {
                            router.push("/messages");
                          }
                        };
                        return (
                          <div key={notif.id} onClick={handleNotifClick} className={`flex items-center gap-3 p-3 md:p-4 rounded-xl transition-all duration-200 cursor-pointer ${notif.unread ? "bg-[#fdfdfd] shadow-[0_0_15px_rgba(244,68,68,0.05)] border border-accent/20" : "bg-background border border-border hover:shadow-sm hover:border-border-strong"}`}>
                            
                            {/* Avatar or Icon */}
                            {notif.type === "circle_welcome" ? (
                              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-accent to-orange-500 flex items-center justify-center flex-shrink-0 shadow-sm shadow-accent/20">
                                <Crown className="w-5 h-5 text-white" />
                              </div>
                            ) : notif.type === "circle_pending" ? (
                              <div className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center flex-shrink-0 shadow-sm">
                                <Hourglass className="w-5 h-5 text-muted" />
                              </div>
                            ) : notif.type === "circle_rejected" ? (
                              <div className="w-10 h-10 rounded-full bg-accent-tint border border-accent-tint-border flex items-center justify-center flex-shrink-0">
                                <X className="w-5 h-5 text-accent" strokeWidth={2.5} />
                              </div>
                            ) : user?.role === "CIRCLE" ? (
                              <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} onClick={(e) => e.stopPropagation()} className={`w-10 h-10 rounded-full overflow-hidden flex-shrink-0 ${user.hasStory ? "ring-2 ring-accent ring-offset-1 ring-offset-white" : "ring-1 ring-border"}`}>
                                {user.avatar && user.avatar !== "" ? <Image src={user.avatar} alt={user.name} width={40} height={40} className="object-cover w-full h-full" /> : <div className="w-full h-full bg-subtle flex items-center justify-center text-muted text-sm font-medium">{user.name.charAt(0).toUpperCase()}</div>}
                              </Link>
                            ) : user ? (
                              <div className={`w-10 h-10 rounded-full overflow-hidden flex-shrink-0 ${user.hasStory ? "ring-2 ring-accent ring-offset-1 ring-offset-white" : "ring-1 ring-border"}`}>
                                {user.avatar && user.avatar !== "" ? <Image src={user.avatar} alt={user.name} width={40} height={40} className="object-cover w-full h-full" /> : <div className="w-full h-full bg-subtle flex items-center justify-center text-muted text-sm font-medium">{user.name.charAt(0).toUpperCase()}</div>}
                              </div>
                            ) : null}

                            {/* Content */}
                            <div className="flex-1 min-w-0">
                              <p className="text-[14px] text-body leading-snug">
                                {user && !isSystemNotif && (
                                  <>
                                    {user.role === "CIRCLE" ? (
                                      <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">{user.name}</Link>
                                    ) : (
                                      <span className="font-semibold">{user.name}</span>
                                    )}
                                    {user.verified && <span className="inline-flex items-center align-middle ml-0.5"><VerifiedBadge className="scale-75" isBlue={user.role === 'ADMIN'} /></span>}
                                    <span className="text-body"> </span>
                                  </>
                                )}
                                <span className="text-body">{getNotifText(notif)}</span>
                              </p>
                              <span className="text-xs text-muted font-medium block mt-1">{formatRelativeTime(notif.time)}</span>
                            </div>

                            {/* Actions and Unread Indicator */}
                            <div className="flex items-center gap-3 flex-shrink-0 pl-2">
                              {notif.type === "follow" && canShowFollowButton && (
                                <button onClick={(e) => { e.stopPropagation(); handleFollow(user.id); }} className={`px-4 py-1.5 text-[13px] font-semibold rounded-lg transition-all ${isFollowingUser ? "bg-card text-body hover:bg-card-hover" : "bg-accent-strong text-white hover:bg-accent-strong-hover"}`}>
                                  {isFollowingUser ? "Following" : "Follow"}
                                </button>
                              )}
                              {notif.postImage && notif.postImage !== "" && (
                                <div className="w-11 h-11 rounded-lg overflow-hidden border border-border">
                                  <Image src={notif.postImage} alt="Post" width={44} height={44} className="object-cover w-full h-full" />
                                </div>
                              )}
                              {notif.unread && (
                                <div className="w-2.5 h-2.5 rounded-full bg-accent shadow-sm flex-shrink-0 ml-1" />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {deduplicated.length === 0 && (
                <div className="text-center py-16">
                  <p className="text-muted text-sm">
                    {notifState.length > 0 ? "No notifications match this filter." : "You’re all caught up. No notifications yet."}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <RightSidebar />
    </>
  );
}
