"use client";

import { ReportPostDialog } from "@/app/components/ReportPost";
import { UpgradeUnlessPending, CIRCLE_REQUESTED_EVENT } from "@/app/components/UpgradeUnlessPending";
import { startVisiblePolling } from "@/app/lib/visible-polling";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useEffect, useRef, useContext, createContext, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { signIn as nextAuthSignIn, signOut as nextAuthSignOut, useSession } from "next-auth/react";
import { motion, AnimatePresence, useAnimation, useMotionValue } from "framer-motion";
import { useGesture } from "@use-gesture/react";
import {
  Activity, Search, Users, Bell, Mail, Bookmark, BarChart3, Settings, User, Home,
  Plus, PenLine, CircleDashed, Eye, EyeOff, X, ChevronLeft, ChevronRight, Heart, Send, MessageCircle,
  Bold, Italic, AlignLeft, AlignCenter, AlignRight, Link as LinkIcon, Link2, List, ListOrdered, Smile, MapPin, Hash, AtSign,
  Clock, ImagePlus, Menu as MenuIcon, Play, Loader2, FileText, Pencil, Trash2,
  Share2, TrendingUp, ChevronUp, Globe, ChevronDown, Volume2, VolumeX, MoreVertical,
} from "lucide-react";
import { FollowingContext, CreatePostContext, CreateStoryContext, AuthContext, StoryContext, MobileContext, HostContext, getAuthSubtitle, type UserRoleType, type UserProfile, type InteractionContext } from "@/app/lib/contexts";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import { getCroppedBlob } from "@/app/lib/crop-image";
import { users, navItems, bottomNavEntries } from "@/app/lib/data";
import { AlbizLogo, VerifiedBadge, TranslateControl } from "@/app/lib/shared-components";
import { Avatar } from "@/app/components/Avatar";
import { api } from "@/app/lib/api";
import { CircleUpgradeFormData } from "@/types/circle-upgrade";
import OnboardModal from "@/app/components/OnboardModal";
import CircleUpgradeForm from "@/components/CircleUpgradeForm";
import AvatarCropModal from "@/app/components/AvatarCropModal";
import CircleWelcomeModal from "@/app/components/CircleWelcomeModal";
import CreateContentModal from "@/app/components/CreateContentModal";
import ArticleCreator from "@/app/components/ArticleCreator";
import { isNative, initNativeApp, haptic, copyToClipboard, showToast } from "@/app/lib/capacitor";
import { signInWithGoogle } from "@/lib/google-signin";
import { signInWithApple } from "@/lib/apple-signin";
import { checkPassword, PASSWORD_HINT } from "@/lib/password-policy";
import { finishFirebaseSignIn, type SocialSignInResult } from "@/lib/firebase-signin";
import { Share as CapacitorShare } from '@capacitor/share';
import { App as CapacitorApp } from '@capacitor/app';
import { usePushNotifications, unregisterPushDevice } from "@/app/lib/use-push-notifications";
import { PushPromptBanner } from "@/app/components/PushPromptBanner";
import { RealtimeProvider, useRealtimeEvents } from "@/app/lib/RealtimeProvider";

import { useContentTranslation } from "@/app/lib/useContentTranslation";
import { normalizeStoryStickers, type StickerElement } from "@/app/lib/storySticker";
import { StoryStickerContent } from "@/app/(main)/stories/StoryStickerContent";
import { StoryElementToolbar } from "@/app/(main)/stories/StoryElementToolbar";
import { MentionPicker } from "@/app/(main)/stories/MentionPicker";
import { HashtagPicker } from "@/app/(main)/stories/HashtagPicker";
import { MusicPicker } from "@/app/(main)/stories/MusicPicker";


function AdStoryViewer({ ad, onClose }: { ad: any; onClose: () => void }) {
  const { currentUserId } = useContext(AuthContext);
  const [progress, setProgress] = useState(0);
  const firedImpression = useRef(false);
  const DURATION = 7000;

  useEffect(() => {
    if (!firedImpression.current) {
      firedImpression.current = true;
      fetch("/api/ads/event", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "IMPRESSION", placement: "Stories", userId: currentUserId }),
      }).catch(() => { });
    }
  }, [ad.campaignId, currentUserId]);

  useEffect(() => {
    const start = Date.now();
    const tick = setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / DURATION) * 100);
      setProgress(pct);
      if (pct >= 100) { clearInterval(tick); onClose(); }
    }, 50);
    return () => clearInterval(tick);
  }, [onClose]);

  const handleCta = () => {
    fetch("/api/ads/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "CLICK", placement: "Stories", userId: currentUserId }),
    }).catch(() => { });
    if (ad.ctaUrl) window.open(ad.ctaUrl, "_blank", "noopener,noreferrer");
    onClose();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      className="fixed inset-0 z-[200] bg-black flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm h-full max-h-[calc(100dvh)] overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Background image */}
        {ad.image ? (
          <Image src={ad.image} alt={ad.title} fill sizes="(max-width: 640px) 100vw, 384px" priority className="object-cover" />
        ) : (
          <div className="absolute inset-0 bg-[#1a1a1a]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/30" />

        {/* Progress bar */}
        <div className="absolute top-3 inset-x-3 h-0.5 bg-white/30 rounded-full overflow-hidden">
          <div className="h-full bg-background rounded-full transition-none" style={{ width: `${progress}%` }} />
        </div>

        {/* Header */}
        <div className="absolute top-6 inset-x-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-white/20 overflow-hidden flex-shrink-0">
              {ad.sponsor?.logo ? (
                <Image src={ad.sponsor.logo} alt={ad.sponsor.name} width={32} height={32} className="object-cover w-full h-full" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-white text-xs font-bold">
                  {(ad.sponsor?.name || "A").charAt(0)}
                </div>
              )}
            </div>
            <span className="text-white text-sm font-semibold">{ad.sponsor?.name}</span>
            <span className="text-white/60 text-xs">· Ad</span>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full bg-black/30 hover:bg-black/50 transition-colors">
            <X className="w-4 h-4 text-white" />
          </button>
        </div>

        {/* Bottom content */}
        <div className="absolute bottom-0 inset-x-0 p-5 pb-8">
          <p className="text-white font-semibold text-lg leading-tight mb-1.5">{ad.title}</p>
          {ad.description && <p className="text-white/70 text-sm mb-4 line-clamp-2">{ad.description}</p>}
          <button
            onClick={handleCta}
            className="w-full py-3 rounded-2xl bg-background text-foreground text-sm font-semibold hover:bg-white/90 transition-colors"
          >
            {ad.ctaText || "Learn More"}
          </button>
        </div>
      </div>
    </motion.div>
  );
}

function StoryViewer({ onClose, viewingUserId, isAuthModalOpen }: { onClose: () => void; viewingUserId?: number | null; isAuthModalOpen?: boolean }) {
  const pathname = usePathname();
  const { currentUserId, userRole, isSignedIn, openAuthModal, requireGuestAuth, userProfile } = useContext(AuthContext);
  const { following } = useContext(FollowingContext);
  const isCircleUser = userRole === "CIRCLE" || userRole === "ADMIN";
  const myHandle = userProfile?.handle || "";

  // Fetch real stories from DB — no placeholders
  const [dbStories, setDbStories] = useState<Record<number, any[]>>({});
  const [dbUsers, setDbUsers] = useState<Record<number, any>>({});
  const [storiesLoaded, setStoriesLoaded] = useState(false);
  const refreshStories = () => {
    // If viewing a specific user's profile, fetch only their stories
    // Otherwise fetch all stories from all users
    const targetUserId = viewingUserId || undefined;
    api.getStories(targetUserId).then((data: any) => {
      const map: Record<number, any[]> = {};
      const userMap: Record<number, any> = {};
      for (const su of (data.storyUsers || [])) {
        // Filter stories based on visibility and user role
        const filteredStories = su.stories.filter((s: any) => {
          // Public stories are visible to everyone
          if (s.visibility === "public") return true;
          // Circle-only stories only visible to Circle users
          if (s.visibility === "circle" && isCircleUser) return true;
          // Circle-only stories not visible to non-Circle users
          return false;
        });
        map[su.user.id] = filteredStories;
        userMap[su.user.id] = su.user;
      }
      setDbStories(map);
      setDbUsers(userMap);
      setStoriesLoaded(true);
    }).catch(() => setStoriesLoaded(true));
  };
  useEffect(() => { refreshStories(); }, [viewingUserId, currentUserId]);

  // Build ordered list of users with real stories only
  const storyUsersList = Object.entries(dbStories).map(([uid, stories]) => {
    const u = dbUsers[Number(uid)] || users.find(u => u.id === Number(uid));
    return u ? { ...u, storyCount: stories.length } : null;
  }).filter((u): u is NonNullable<typeof u> => {
    if (!u || u.storyCount === 0) return false;
    return true;
  });

  const startUserIdx = 0; // Always start at index 0 since we only fetch one user's stories
  const [userIndex, setUserIndex] = useState(startUserIdx);
  const [current, setCurrent] = useState(0);
  const [progress, setProgress] = useState(0);
  const [replySent, setReplySent] = useState(false);
  const [showInsights, setShowInsights] = useState(false);
  const [showOwnerMenu, setShowOwnerMenu] = useState(false);
  const [insightsTab, setInsightsTab] = useState<"viewers" | "activity" | "responses">("viewers");
  const [liked, setLiked] = useState<Set<number>>(new Set());
  const [paused, setPaused] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [insightsData, setInsightsData] = useState<any>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [showHighlightPicker, setShowHighlightPicker] = useState(false);
  const [myHighlights, setMyHighlights] = useState<any[]>([]);
  const [newHighlightName, setNewHighlightName] = useState("");
  const [highlightSaving, setHighlightSaving] = useState(false);

  const storyOwnerId = storyUsersList[userIndex]?.id || currentUserId || 1;
  const storyOwner = dbUsers[storyOwnerId] || users.find(u => u.id === storyOwnerId) || users[0];

  // Map DB stories — ordered oldest first (API returns asc)
  const rawStories = dbStories[storyOwnerId] || [];
  const userStories = rawStories.map((s: any) => ({
    id: s.id,
    image: s.imageUrl,
    time: new Date(s.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true }),
    views: s.views,
    likes: s.likes,
    shares: s.shares || 0,
    dbId: s.id,
    textOverlay: s.textOverlay || null,
    textColor: s.textColor || "#ffffff",
    textBold: s.textBold ?? false,
    textItalic: s.textItalic ?? false,
    textAlign: s.textAlign ?? "center",
    textPosX: s.textPosX ?? 50,
    textPosY: s.textPosY ?? 50,
    textScale: s.textScale ?? 1,
    textRotation: s.textRotation ?? 0,
    textOpacity: s.textOpacity ?? 1,
    textBackgroundColor: s.textBackgroundColor ?? null,
    location: s.location || null,
    locPosX: s.locPosX ?? 50,
    locPosY: s.locPosY ?? 20,
    imgPosX: s.imgPosX ?? 0,
    imgPosY: s.imgPosY ?? 0,
    imgScale: s.imgScale ?? 1,
    imgFit: s.imgFit || "contain",
    stickers: s.stickers ?? null,
  }));

  const isOwnStory = storyOwnerId === currentUserId;
  const story = userStories[current] || userStories[0];

  const {
    translated: translatedStoryFields,
    showTranslated: showTranslatedStory,
    isTranslatable: isStoryTranslatable,
    needsLanguage: storyNeedsLanguage,
    state: storyTranslateState,
    handleTranslate: handleTranslateStory,
    toggleOriginal: toggleOriginalStory,
    isRtl: isStoryRtl,
  } = useContentTranslation("story", story?.dbId ?? 0, {
    content: story?.textOverlay ?? undefined,
  });
  const displayStoryText = showTranslatedStory ? translatedStoryFields?.content ?? story?.textOverlay : story?.textOverlay;

  // If this story has a real question sticker, the reply box below doubles as
  // its answer box (Instagram-style — answering a question is just a targeted
  // reply, not a separate inbox).
  const activeQuestion = story
    ? normalizeStoryStickers(story.stickers).find((el): el is StickerElement & { type: "question" } => el.type === "question" && !!el.data.prompt)
    : undefined;

  // Prefill the answer box with the viewer's own prior response, if any —
  // supports "intentionally updating" an answer instead of only ever blank.
  useEffect(() => {
    if (!activeQuestion || !story?.dbId) return;
    api.getMyQuestionResponse(story.dbId, activeQuestion.id)
      .then((res) => { if (res.answer) setReplyText(res.answer); })
      .catch(() => {});
  }, [activeQuestion?.id, story?.dbId]);

  // Music sticker playback — a hidden <audio> element driven by the same
  // paused/current state as the story's own progress timer, trimmed to the
  // range chosen in the editor.
  const activeMusic = story
    ? normalizeStoryStickers(story.stickers).find((el): el is StickerElement & { type: "music" } => el.type === "music" && !!el.data.audioUrl)
    : undefined;
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const [musicMuted, setMusicMuted] = useState(false);

  useEffect(() => {
    const audio = musicAudioRef.current;
    if (!audio || !activeMusic) return;
    audio.currentTime = activeMusic.data.trimStart ?? 0;
    const onTimeUpdate = () => {
      const end = activeMusic.data.trimEnd;
      if (end && audio.currentTime >= end) audio.currentTime = activeMusic.data.trimStart ?? 0;
    };
    audio.addEventListener("timeupdate", onTimeUpdate);
    return () => audio.removeEventListener("timeupdate", onTimeUpdate);
  }, [activeMusic?.id, current]);

  useEffect(() => {
    const audio = musicAudioRef.current;
    if (!audio || !activeMusic) return;
    if (paused || showInsights || isAuthModalOpen) audio.pause();
    else audio.play().catch(() => {});
  }, [paused, showInsights, isAuthModalOpen, activeMusic?.id]);

  // A question sticker's "answer" is a dedicated, private response, not a
  // DM — everything else typed in this box is a normal reply to the owner.
  const submitReplyOrAnswer = () => {
    const text = replyText.trim();
    if (!text) return;
    if (activeQuestion && story?.dbId) {
      api.submitQuestionResponse(story.dbId, activeQuestion.id, text).catch(() => {});
    } else {
      api.sendMessage(storyOwnerId, text, { storyImage: story.image }).catch(() => {});
    }
    setReplyText(""); setReplySent(true); setPaused(false);
    setTimeout(() => setReplySent(false), 2000);
  };

  // Close if no stories available
  useEffect(() => {
    if (storiesLoaded && userStories.length === 0) onClose();
  }, [storiesLoaded, userStories.length]);

  // Delete current story
  const handleDeleteStory = () => {
    if (!story?.dbId) return;
    api.deleteStory(story.dbId, currentUserId).then(() => {
      refreshStories();
      if (current > 0) setCurrent(c => c - 1);
      else if (userStories.length <= 1) onClose();
      setShowInsights(false);
    }).catch(() => { });
  };

  // Archive current story
  const handleArchiveStory = () => {
    if (!story?.dbId) return;
    api.updateStory(story.dbId, currentUserId, "archive").then(() => {
      refreshStories();
      if (current > 0) setCurrent(c => c - 1);
      else if (userStories.length <= 1) onClose();
      setShowInsights(false);
    }).catch(() => { });
  };

  // Add to Highlight
  const openHighlightPicker = () => {
    if (!myHandle) return;
    setPaused(true);
    setShowOwnerMenu(false);
    setShowHighlightPicker(true);
    api.getMyHighlights(myHandle).then(setMyHighlights).catch(() => setMyHighlights([]));
  };

  const addToExistingHighlight = (hlId: number) => {
    if (!myHandle || !story?.image) return;
    setHighlightSaving(true);
    api.addStoryToHighlight(myHandle, { highlightId: hlId, imageUrl: story.image })
      .then(() => { setShowHighlightPicker(false); setPaused(false); setHighlightSaving(false); })
      .catch(() => setHighlightSaving(false));
  };

  const createNewHighlightWithStory = () => {
    if (!myHandle || !story?.image) return;
    const name = newHighlightName.trim() || "Highlight";
    setHighlightSaving(true);
    api.addStoryToHighlight(myHandle, { imageUrl: story.image, highlightName: name })
      .then(() => { setShowHighlightPicker(false); setPaused(false); setHighlightSaving(false); setNewHighlightName(""); })
      .catch(() => setHighlightSaving(false));
  };

  const storyCircleViewers: any[] = insightsData?.viewers?.circle || [];
  const anonymousViewerCount: number = insightsData?.viewers?.other?.length || 0;
  const totalShares = story?.shares || 0;

  // Flag to defer closing to a useEffect (avoids setState-during-render)
  const [shouldClose, setShouldClose] = useState(false);
  useEffect(() => { if (shouldClose) onClose(); }, [shouldClose]);

  // Advance to next user's stories
  const advanceToNextUser = () => {
    if (userIndex < storyUsersList.length - 1) {
      setUserIndex(i => i + 1);
      setCurrent(0);
      setProgress(0);
      setShowInsights(false);
      setLiked(new Set());
      setReplyText("");
      setReplySent(false);
    } else {
      setShouldClose(true);
    }
  };

  // Go back to previous user's last story
  const retreatToPrevUser = () => {
    if (userIndex > 0) {
      const prevIdx = userIndex - 1;
      const prevUserId = storyUsersList[prevIdx]?.id;
      const prevCount = prevUserId ? (dbStories[prevUserId]?.length || 0) : 0;
      setUserIndex(prevIdx);
      setCurrent(Math.max(0, prevCount - 1));
      setProgress(0);
      setShowInsights(false);
    }
  };

  useEffect(() => {
    if (paused || showInsights || isAuthModalOpen) return;
    const interval = setInterval(() => {
      setProgress(prev => prev >= 100 ? 100 : prev + 2);
    }, 100);
    return () => clearInterval(interval);
  }, [paused, showInsights, isAuthModalOpen]);

  useEffect(() => {
    if (progress >= 100) {
      if (current < userStories.length - 1) {
        setCurrent(c => c + 1);
        setProgress(0);
      } else {
        advanceToNextUser();
      }
    }
  }, [progress, current, userStories.length]);

  const goNext = () => {
    if (current < userStories.length - 1) {
      setCurrent(c => c + 1);
      setProgress(0);
      setShowInsights(false);
      setShowOwnerMenu(false);
    } else {
      advanceToNextUser();
    }
  };

  const goPrev = () => {
    if (current > 0) {
      setCurrent(c => c - 1);
      setProgress(0);
      setShowInsights(false);
      setShowOwnerMenu(false);
    } else {
      retreatToPrevUser();
    }
  };

  const toggleLike = () => {
    if (!isSignedIn) { requireGuestAuth("like", toggleLike); return; }
    if (isOwnStory) return; // can't like own story
    const wasLiked = liked.has(current);
    setLiked(prev => {
      const next = new Set(prev);
      if (next.has(current)) next.delete(current);
      else next.add(current);
      return next;
    });
    // Persist to DB
    if (story?.dbId) {
      api.storyAction(story.dbId, wasLiked ? "unlike" : "like", currentUserId).catch(() => { });
    }
  };

  const handleShare = async () => {
    if (story?.image) {
      const url = typeof window !== "undefined" ? window.location.href : "";
      const title = `${storyOwner.name}'s Story`;
      const text = story.textOverlay || "Check out this story!";

      if (isNative) {
        try {
          await CapacitorShare.share({ title, text, url });
        } catch (err) {
          console.error("Share failed:", err);
        }
        return;
      }

      try {
        if (navigator.share) {
          await navigator.share({ title, text, url });
        } else {
          // Fallback: copy to clipboard
          const success = await copyToClipboard(url);
          if (success) {
            showToast("Link copied");
          } else {
            showToast("Sharing is not supported on this device");
          }
        }
      } catch (err) {
        console.error("Share failed:", err);
      }
    }
  };

  const openInsights = async () => {
    setPaused(true);
    setShowInsights(true);
    setInsightsTab("viewers");
    setLoadingInsights(true);
    setInsightsData(null);

    if (story?.dbId && isOwnStory) {
      try {
        const data = await fetch(`/api/stories/${story.dbId}/insights`).then(r => r.json());
        setInsightsData(data);
      } catch (e) {
        console.error("Failed to fetch insights:", e);
      } finally {
        setLoadingInsights(false);
      }
    } else {
      setLoadingInsights(false);
    }
  };

  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = "unset"; }; }, []);

  // Track views for real DB stories
  useEffect(() => {
    if (story?.dbId) {
      api.storyAction(story.dbId, "view", currentUserId).catch(() => { });
    }
  }, [current, userIndex, story?.dbId, currentUserId]);

  // If no story available, show loading or nothing
  if (!story) return (
    <div className="fixed inset-0 z-[200] bg-black flex items-center justify-center">
      {!storiesLoaded && <Loader2 className="w-8 h-8 text-white/50 animate-spin" />}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[200] bg-black flex md:bg-black/95 items-center justify-center">
      {/* Progress bars */}
      <div className="absolute top-0 left-0 right-0 z-30 flex gap-1 px-3 pt-3 md:max-w-md md:mx-auto">
        {userStories.map((_, i) => (
          <div key={i} className="flex-1 h-0.5 rounded-full bg-white/30 overflow-hidden">
            <div className="h-full bg-background rounded-full transition-all duration-100 ease-linear" style={{ width: `${i < current ? 100 : i === current ? progress : 0}%` }} />
          </div>
        ))}
      </div>

      {/* Header */}
      <div className="absolute top-6 left-0 right-0 z-30 flex items-center justify-between px-4 md:max-w-md md:mx-auto">
        <Link href={`/${storyOwner.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex items-center gap-3 hover:opacity-80 transition-opacity">
          <Avatar src={storyOwner.avatar} name={storyOwner.name} size={40} className="ring-2 ring-white/50" />
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-white text-sm font-semibold">{storyOwner.name}</span>
              {storyOwner.verified && <VerifiedBadge className="scale-75" />}
            </div>
            <span className="text-white/60 text-xs">{story.time}</span>
          </div>
        </Link>
        <div className="flex items-center gap-2">
          {activeMusic && (
            <button onClick={() => setMusicMuted(m => !m)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
              {musicMuted ? <VolumeX className="w-5 h-5 text-white" /> : <Volume2 className="w-5 h-5 text-white" />}
            </button>
          )}
          {isOwnStory && (
            <div className="relative">
              <button
                onClick={() => { setShowOwnerMenu(prev => !prev); setPaused(true); }}
                className="p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <MoreVertical className="w-5 h-5 text-white" />
              </button>
              {showOwnerMenu && (
                <>
                  <div className="fixed inset-0 z-[201]" onClick={() => { setShowOwnerMenu(false); setPaused(false); }} />
                  <div className="absolute top-full right-0 mt-1 z-[202] bg-[#1c1c1e] rounded-2xl overflow-hidden shadow-2xl min-w-[150px]">
                    <button
                      onClick={openHighlightPicker}
                      className="w-full flex items-center gap-3 px-4 py-3 text-white/80 text-sm hover:bg-white/5 transition-colors"
                    >
                      <Plus className="w-4 h-4 flex-shrink-0" />
                      Add to Highlight
                    </button>
                    <div className="h-px bg-white/10 mx-4" />
                    <button
                      onClick={() => { handleArchiveStory(); setShowOwnerMenu(false); }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-white/80 text-sm hover:bg-white/5 transition-colors"
                    >
                      <Bookmark className="w-4 h-4 flex-shrink-0" />
                      Archive
                    </button>
                    <div className="h-px bg-white/10 mx-4" />
                    <button
                      onClick={() => { handleDeleteStory(); setShowOwnerMenu(false); }}
                      className="w-full flex items-center gap-3 px-4 py-3 text-accent text-sm hover:bg-white/5 transition-colors"
                    >
                      <Trash2 className="w-4 h-4 flex-shrink-0" />
                      Delete
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          <button onClick={() => setPaused(p => !p)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            {paused ? (
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
            ) : (
              <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
            )}
          </button>
          <button onClick={onClose} className="p-2 hover:bg-white/10 rounded-full transition-colors">
            <X className="w-6 h-6 text-white" />
          </button>
        </div>
      </div>

      {activeMusic && <audio ref={musicAudioRef} src={activeMusic.data.audioUrl} muted={musicMuted} loop={false} />}

      {/* Forward / Backward buttons — hidden on mobile, tap areas handle nav */}
      <button
        onClick={goPrev}
        disabled={current === 0}
        className={`hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full items-center justify-center transition-all ${current === 0 ? "opacity-0 pointer-events-none" : "bg-white/15 hover:bg-white/25 backdrop-blur-sm"
          }`}
      >
        <ChevronLeft className="w-5 h-5 text-white" />
      </button>
      <button
        onClick={goNext}
        className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm items-center justify-center transition-all"
      >
        <ChevronRight className="w-5 h-5 text-white" />
      </button>

      {/* Story image — keyed per story so each one gets a clean mount */}
      <div className="w-full h-full md:h-auto md:max-w-md md:aspect-[9/16] relative md:rounded-xl overflow-hidden bg-black">
        <div key={`story-${storyOwnerId}-${current}`} className="absolute inset-0 animate-storyFadeIn">
          <Image
            src={story.image}
            alt={`Story ${current + 1}`}
            fill
            unoptimized
            className={`${story.imgFit === "cover" ? "object-cover" : "object-contain"} bg-black`}
            style={{ transform: `translate(${story.imgPosX || 0}px, ${story.imgPosY || 0}px) scale(${story.imgScale || 1})` }}
          />

          {/* Text overlay — at saved position */}
          {story.textOverlay && (
            <div
              className="absolute z-30 px-2 max-w-[90%]"
              style={{
                left: `${story.textPosX ?? 50}%`,
                top: `${story.textPosY ?? 50}%`,
                transform: `translate(-50%, -50%) rotate(${story.textRotation ?? 0}deg) scale(${story.textScale ?? 1})`,
                opacity: story.textOpacity ?? 1,
                ...(story.textBackgroundColor ? { backgroundColor: story.textBackgroundColor, borderRadius: 8, padding: "4px 8px" } : {}),
              }}
            >
              <p
                className={`text-xl drop-shadow-lg ${showTranslatedStory ? "whitespace-normal" : "whitespace-nowrap"} ${story.textBold ? "font-bold" : "font-medium"} ${story.textItalic ? "italic" : ""}`}
                style={{ color: story.textColor || "#ffffff", textAlign: (story.textAlign || "center") as any }}
                dir={isStoryRtl ? "rtl" : undefined}
              >
                {displayStoryText}
              </p>
            </div>
          )}

          {/* Location badge — at saved position */}
          {story.location && (
            <div
              className="absolute z-30 flex items-center gap-1 bg-black/40 backdrop-blur-sm rounded-full px-2.5 py-1"
              style={{
                left: `${story.locPosX ?? 50}%`,
                top: `${story.locPosY ?? 20}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <MapPin className="w-3 h-3 text-white" />
              <span className="text-white text-xs font-medium">{story.location}</span>
            </div>
          )}

          {/* Saved stickers — normalized so old (position-only) and new (content-bearing) shapes both render */}
          {normalizeStoryStickers(story.stickers).map((el) => {
            const style: React.CSSProperties = {
              left: `${el.x}%`,
              top: `${el.y}%`,
              transform: `translate(-50%, -50%) rotate(${el.rotation}deg) scale(${el.scale})`,
              opacity: el.opacity,
              zIndex: 30 + el.zIndex,
              filter: (el.blur ?? 0) > 0 ? `blur(${el.blur}px)` : undefined,
            };
            const bg =
              el.type === "poll" || el.type === "question"
                ? "rounded-2xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.22)]"
                : el.type === "music"
                ? "bg-black/80 backdrop-blur-md rounded-full px-3 py-1.5 flex items-center gap-2 shadow-[0_2px_12px_rgba(0,0,0,0.35)]"
                : "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]";
            return (
              <div key={el.id} className={`absolute ${bg}`} style={style}>
                <StoryStickerContent
                  element={el}
                  storyTime={story.time}
                  storyId={story.dbId}
                  isSignedIn={isSignedIn}
                  requireGuestAuth={requireGuestAuth}
                />
              </div>
            );
          })}
        </div>

        {/* Gradients — outside the keyed container so they don't flash */}
        <div className="absolute top-0 left-0 right-0 h-28 bg-gradient-to-b from-black/60 to-transparent z-10 pointer-events-none" />
        <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />

        {/* Bottom section — different for own vs others */}
        <div className="absolute bottom-0 left-0 right-0 z-20 px-4 pb-4">
          {isStoryTranslatable && (
            <div className="flex justify-center mb-2">
              <TranslateControl
                needsLanguage={storyNeedsLanguage}
                showTranslated={showTranslatedStory}
                state={storyTranslateState}
                handleTranslate={handleTranslateStory}
                toggleOriginal={toggleOriginalStory}
                variant="dark"
                className="text-xs text-white/70 hover:text-white transition-colors bg-black/30 backdrop-blur-sm rounded-full px-3 py-1 disabled:opacity-60"
              />
            </div>
          )}
          {isOwnStory ? (
            /* ── OWN STORY: Show analytics summary + swipe-up hint ── */
            <div>
              {/* Swipe up / tap hint */}
              <button
                onClick={openInsights}
                className="w-full flex flex-col items-center mb-3 group"
              >
                <ChevronUp className="w-5 h-5 text-white/60 group-hover:text-white transition-colors animate-bounce" />
                <span className="text-white/50 text-[10px] group-hover:text-white/80 transition-colors">View insights</span>
              </button>
              {/* Quick stats row */}
              <div className="flex items-center justify-between">
                <button onClick={openInsights} className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5 text-white/90">
                    <Eye className="w-4 h-4" />
                    <span className="text-sm font-medium">{story.views}</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-white/90">
                    <Heart className="w-4 h-4" />
                    <span className="text-sm font-medium">{story.likes}</span>
                  </span>
                  {totalShares > 0 && (
                    <span className="flex items-center gap-1.5 text-white/90">
                      <Share2 className="w-4 h-4" />
                      <span className="text-sm font-medium">{totalShares}</span>
                    </span>
                  )}
                </button>
                {/* Stacked viewer avatars */}
                <button onClick={openInsights} className="flex items-center -space-x-2">
                  {story?.views > 0 ? (
                    <>
                      {/* Show up to 3 viewer placeholders based on actual view count */}
                      {Array.from({ length: Math.min(3, story.views) }, (_, i) => (
                        <div key={`viewer-${i}`} className="w-7 h-7 rounded-full bg-[#d4d4d4/50] ring-2 ring-black/80 flex items-center justify-center">
                          <User className="w-3 h-3 text-gray-400" />
                        </div>
                      ))}
                      {story.views > 3 && (
                        <div className="w-7 h-7 rounded-full bg-white/20 ring-2 ring-black/80 flex items-center justify-center">
                          <span className="text-[11px] text-white font-semibold">+{story.views - 3}</span>
                        </div>
                      )}
                    </>
                  ) : (
                    /* No views yet */
                    <div className="w-7 h-7 rounded-full bg-[#d4d4d4/30] ring-2 ring-black/80 flex items-center justify-center">
                      <Eye className="w-3 h-3 text-gray-500" />
                    </div>
                  )}
                </button>
              </div>
            </div>
          ) : (
            /* ── OTHER'S STORY: Circle users can reply (goes to DMs), others can only like ── */
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                {isCircleUser ? (
                  /* Circle user — full reply input that sends to messages.
                     Doubles as the answer box when the story has a question sticker. */
                  <div className="flex-1 flex items-center gap-2 bg-white/10 backdrop-blur-sm rounded-full px-4 py-2.5 border border-white/20">
                    {replySent ? (
                      <span className="flex-1 text-sm text-white/70 text-center">Sent to {storyOwner.name.split(" ")[0]}</span>
                    ) : (
                      <>
                        <input
                          value={replyText}
                          onChange={e => setReplyText(e.target.value)}
                          placeholder={activeQuestion ? "Type your answer..." : `Reply to ${storyOwner.name.split(" ")[0]}...`}
                          className="flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/40"
                          onFocus={() => setPaused(true)}
                          onBlur={() => { if (!replyText) setPaused(false); }}
                          onKeyDown={e => {
                            if (e.key === "Enter" && replyText.trim()) {
                              submitReplyOrAnswer();
                            }
                          }}
                        />
                        {replyText && (
                          <button onClick={submitReplyOrAnswer} className="text-accent text-xs font-semibold">Send</button>
                        )}
                      </>
                    )}
                  </div>
                ) : null}
                <button onClick={toggleLike} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                  <Heart className={`w-6 h-6 ${liked.has(current) ? "text-accent fill-accent" : "text-white"}`} />
                </button>
                <button onClick={handleShare} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                  <Share2 className="w-5 h-5 text-white" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Tap areas for navigation */}
      <button onClick={goPrev} className="absolute left-0 top-20 w-1/4 h-[calc(100%-200px)] z-20" />
      <button onClick={goNext} className="absolute right-0 top-20 w-1/4 h-[calc(100%-200px)] z-20" />

      {/* ── INSIGHTS PANEL (own stories only) — slides up from bottom ── */}
      {showInsights && isOwnStory && (
        <div className="fixed inset-0 z-40" onClick={() => { setShowInsights(false); setPaused(false); }}>
          <div className="absolute bottom-0 left-0 right-0 md:max-w-md md:mx-auto" onClick={e => e.stopPropagation()}>
            <div className="bg-[#1a1a1a] rounded-t-2xl max-h-[70vh] overflow-hidden">
              {/* Drag handle */}
              <div className="flex justify-center pt-3 pb-1">
                <div className="w-10 h-1 rounded-full bg-white/20" />
              </div>

              {/* Insights header with stats */}
              <div className="px-5 pb-3">
                <div className="flex items-center justify-between mb-4">
                  <span className="text-white text-base font-semibold">Story insights</span>
                  <button onClick={() => { setShowInsights(false); setPaused(false); }} className="p-1 hover:bg-white/10 rounded-full">
                    <X className="w-5 h-5 text-white/60" />
                  </button>
                </div>

                {/* Stats cards */}
                <div className="grid grid-cols-3 gap-2 mb-4">
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <Eye className="w-4 h-4 text-white/50 mx-auto mb-1" />
                    <span className="text-xl font-bold text-white block">{loadingInsights ? "-" : (insightsData?.stats?.views ?? story.views)}</span>
                    <span className="text-[10px] text-white/40">Views</span>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <Heart className="w-4 h-4 text-white/50 mx-auto mb-1" />
                    <span className="text-xl font-bold text-white block">{loadingInsights ? "-" : (insightsData?.stats?.likes ?? story.likes)}</span>
                    <span className="text-[10px] text-white/40">Likes</span>
                  </div>
                  <div className="bg-white/5 rounded-xl p-3 text-center">
                    <Share2 className="w-4 h-4 text-white/50 mx-auto mb-1" />
                    <span className="text-xl font-bold text-white block">{loadingInsights ? "-" : (insightsData?.stats?.shares ?? story.shares)}</span>
                    <span className="text-[10px] text-white/40">Shares</span>
                  </div>
                </div>

                {/* Reach summary */}
                <div className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/5 mb-3">
                  <TrendingUp className="w-4 h-4 text-[#22c55e]" />
                  <span className="text-xs text-white/70">
                    {loadingInsights ? (
                      "Loading..."
                    ) : insightsData?.viewers ? (
                      <>
                        <span className="text-[#22c55e] font-semibold">{insightsData.viewers.circle?.length || 0} Circle members</span> and <span className="text-white/90 font-semibold">{insightsData.viewers.other?.length || 0} others</span> reached
                      </>
                    ) : (
                      <>
                        <span className="text-[#22c55e] font-semibold">{storyCircleViewers.length} Circle members</span> and <span className="text-white/90 font-semibold">{anonymousViewerCount} others</span> reached
                      </>
                    )}
                  </span>
                </div>
              </div>

              {/* Tab switcher */}
              <div className="flex border-b border-white/10">
                <button
                  onClick={() => setInsightsTab("viewers")}
                  className={`flex-1 py-2.5 text-xs font-medium text-center transition-colors ${insightsTab === "viewers" ? "text-white border-b-2 border-accent" : "text-white/40"}`}
                >
                  Viewers
                </button>
                <button
                  onClick={() => setInsightsTab("activity")}
                  className={`flex-1 py-2.5 text-xs font-medium text-center transition-colors ${insightsTab === "activity" ? "text-white border-b-2 border-accent" : "text-white/40"}`}
                >
                  Activity
                </button>
                {activeQuestion && (
                  <button
                    onClick={() => setInsightsTab("responses")}
                    className={`flex-1 py-2.5 text-xs font-medium text-center transition-colors ${insightsTab === "responses" ? "text-white border-b-2 border-accent" : "text-white/40"}`}
                  >
                    Responses
                  </button>
                )}
              </div>

              {/* Tab content */}
              <div className="overflow-y-auto max-h-[35vh]">
                {insightsTab === "responses" ? (
                  /* Responses tab — private answers to the story's Question sticker */
                  <div className="px-2 py-2">
                    {loadingInsights ? (
                      <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
                    ) : (insightsData?.questionResponses?.circle?.length || insightsData?.questionResponses?.other?.length) ? (
                      <>
                        {[...(insightsData.questionResponses.circle ?? []), ...(insightsData.questionResponses.other ?? [])].map((r: any) => (
                          <div key={r.id} className="flex items-start gap-3 px-3 py-2.5 rounded-xl">
                            <Avatar src={r.avatar} name={r.name} size={36} className="ring-1 ring-white/20" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-white text-sm font-medium truncate">{r.name}</span>
                                {r.verified && <VerifiedBadge className="scale-75" />}
                                <span className="text-white/30 text-[10px] ml-auto flex-shrink-0">{r.respondedAt}</span>
                              </div>
                              <p className="text-white/70 text-xs mt-0.5">{r.answer}</p>
                            </div>
                          </div>
                        ))}
                      </>
                    ) : (
                      <p className="text-center py-6 text-white/30 text-xs">No responses yet</p>
                    )}
                  </div>
                ) : insightsTab === "viewers" ? (
                  <div className="px-2 py-2">
                    {loadingInsights ? (
                      <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
                    ) : insightsData?.viewers ? (
                      <>
                        {/* Circle member viewers with profiles */}
                        {insightsData.viewers.circle?.map((viewer: any) => (
                          <Link key={viewer.id} href={`/${viewer.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors">
                            <Avatar src={viewer.avatar} name={viewer.name} size={40} className="ring-1 ring-white/20" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-white text-sm font-medium truncate">{viewer.name}</span>
                                {viewer.verified && <VerifiedBadge className="scale-75" />}
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-accent/20 text-accent flex-shrink-0">Circle</span>
                              </div>
                              <span className="text-white/40 text-xs">{viewer.viewedAt}</span>
                            </div>
                          </Link>
                        ))}

                        {/* Other viewers (non-followers) */}
                        {insightsData.viewers.other?.map((viewer: any) => (
                          <div key={viewer.id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl">
                            <Avatar src={viewer.avatar} name={viewer.name} size={40} className="ring-1 ring-white/20" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-white text-sm font-medium truncate">{viewer.name}</span>
                                {viewer.verified && <VerifiedBadge className="scale-75" />}
                              </div>
                              <span className="text-white/40 text-xs">{viewer.viewedAt}</span>
                            </div>
                          </div>
                        ))}
                      </>
                    ) : (
                      <>
                        {/* Derived viewer list */}
                        {storyCircleViewers.map(viewer => (
                          <Link key={viewer.id} href={`/${viewer.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors">
                            <Avatar src={viewer.avatar} name={viewer.name} size={40} className="ring-1 ring-white/20" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-white text-sm font-medium truncate">{viewer.name}</span>
                                {viewer.verified && <VerifiedBadge className="scale-75" />}
                                <span className="px-1.5 py-0.5 rounded text-[11px] font-semibold bg-accent/20 text-accent flex-shrink-0">Circle</span>
                              </div>
                              <span className="text-white/40 text-xs">{viewer.viewedAt}</span>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              {viewer.likedStory && <Heart className="w-3.5 h-3.5 text-accent fill-accent" />}
                            </div>
                          </Link>
                        ))}

                        {anonymousViewerCount > 0 && (
                          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl">
                            <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0">
                              <Users className="w-5 h-5 text-white/40" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="text-white/60 text-sm">+{anonymousViewerCount} other viewers</span>
                              <span className="text-white/30 text-xs block">Non-Circle members (anonymous)</span>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ) : (
                  /* Activity tab — likes and shares breakdown */
                  <div className="px-4 py-3 space-y-4">
                    {loadingInsights ? (
                      <div className="flex justify-center py-4"><Loader2 className="w-5 h-5 text-white/30 animate-spin" /></div>
                    ) : insightsData?.likes ? (
                      <>
                        {/* Likes section */}
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <Heart className="w-3.5 h-3.5 text-accent" />
                            <span className="text-xs text-white/50 font-medium">{insightsData.stats?.likes || 0} likes</span>
                          </div>
                          <div className="space-y-1">
                            {insightsData.likes.circle?.map((liker: any) => (
                              <Link key={liker.id} href={`/${liker.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex items-center gap-2.5 py-1.5 hover:opacity-80 transition-opacity">
                                <Avatar src={liker.avatar} name={liker.name} size={32} className="ring-1 ring-white/20" />
                                <span className="text-white text-xs font-medium truncate">{liker.name}</span>
                                <Heart className="w-3 h-3 text-accent fill-accent ml-auto flex-shrink-0" />
                              </Link>
                            ))}
                            {insightsData.likes.other?.map((liker: any) => (
                              <div key={liker.id} className="flex items-center gap-2.5 py-1.5">
                                <Avatar src={liker.avatar} name={liker.name} size={32} className="ring-1 ring-white/20" />
                                <span className="text-white text-xs font-medium truncate">{liker.name}</span>
                                <Heart className="w-3 h-3 text-accent fill-accent ml-auto flex-shrink-0" />
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Shares section */}
                        {(insightsData.stats?.shares || 0) > 0 && (
                          <div>
                            <div className="flex items-center gap-2 mb-2">
                              <Share2 className="w-3.5 h-3.5 text-[#3B82F6]" />
                              <span className="text-xs text-white/50 font-medium">{insightsData.stats.shares} shares</span>
                            </div>
                            <span className="text-white/30 text-[10px]">Shared via direct message</span>
                          </div>
                        )}

                        {/* Engagement rate */}
                        <div className="bg-white/5 rounded-xl p-3">
                          <div className="flex items-center gap-2 mb-1">
                            <TrendingUp className="w-3.5 h-3.5 text-[#22c55e]" />
                            <span className="text-xs text-white/60">Engagement rate</span>
                          </div>
                          <span className="text-lg font-bold text-white">{(insightsData.stats?.views || 0) > 0 ? Math.round(((insightsData.stats?.likes || 0) / (insightsData.stats?.views || 1)) * 100) : 0}%</span>
                          <span className="text-[10px] text-white/30 block">Based on likes / views</span>
                        </div>
                      </>
                    ) : (
                      <>
                        {/* Derived likes list */}
                        <div>
                          <div className="flex items-center gap-2 mb-2">
                            <Heart className="w-3.5 h-3.5 text-accent" />
                            <span className="text-xs text-white/50 font-medium">{story.likes} likes</span>
                          </div>
                          <div className="space-y-1">
                            {storyCircleViewers.filter(v => v.likedStory).map(viewer => (
                              <Link key={viewer.id} href={`/${viewer.handle}?from=${encodeURIComponent(pathname)}`} onClick={onClose} className="flex items-center gap-2.5 py-1.5 hover:opacity-80 transition-opacity">
                                <Avatar src={viewer.avatar} name={viewer.name} size={32} className="ring-1 ring-white/20" />
                                <span className="text-white text-xs font-medium truncate">{viewer.name}</span>
                                <Heart className="w-3 h-3 text-accent fill-accent ml-auto flex-shrink-0" />
                              </Link>
                            ))}
                            {story.likes > storyCircleViewers.filter(v => v.likedStory).length && (
                              <span className="text-white/30 text-[10px] block mt-1">+{story.likes - storyCircleViewers.filter(v => v.likedStory).length} from other viewers</span>
                            )}
                          </div>
                        </div>

                        {totalShares > 0 && (
                          <div>
                            <div className="flex items-center gap-2 mb-2">
                              <Share2 className="w-3.5 h-3.5 text-[#3B82F6]" />
                              <span className="text-xs text-white/50 font-medium">{totalShares} shares</span>
                            </div>
                            <span className="text-white/30 text-[10px]">Shared via direct message</span>
                          </div>
                        )}

                        <div className="bg-white/5 rounded-xl p-3">
                          <div className="flex items-center gap-2 mb-1">
                            <TrendingUp className="w-3.5 h-3.5 text-[#22c55e]" />
                            <span className="text-xs text-white/60">Engagement rate</span>
                          </div>
                          <span className="text-lg font-bold text-white">{story.views > 0 ? Math.round((story.likes / story.views) * 100) : 0}%</span>
                          <span className="text-[10px] text-white/30 block">Based on likes / views</span>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Story actions — archive & delete */}
              {story?.dbId && (
                <div className="px-4 py-3 border-t border-white/10 flex items-center gap-2">
                  <button onClick={handleArchiveStory} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 transition-colors text-white/70">
                    <Bookmark className="w-4 h-4" />
                    <span className="text-xs font-medium">Archive</span>
                  </button>
                  <button onClick={handleDeleteStory} className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-accent/10 hover:bg-accent/20 transition-colors text-accent">
                    <Trash2 className="w-4 h-4" />
                    <span className="text-xs font-medium">Delete</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add to Highlight picker */}
      {showHighlightPicker && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/70">
          <div className="bg-[#1c1c1e] rounded-2xl w-[320px] max-h-[420px] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <span className="text-white text-sm font-semibold">Add to Highlight</span>
              <button onClick={() => { setShowHighlightPicker(false); setPaused(false); }} className="p-1 hover:bg-white/10 rounded-full">
                <X className="w-4 h-4 text-white/60" />
              </button>
            </div>
            <div className="px-4 py-3 overflow-y-auto max-h-[280px]">
              {myHighlights.length > 0 && (
                <div className="space-y-2 mb-4">
                  {myHighlights.map((hl: any) => (
                    <button
                      key={hl.id}
                      onClick={() => addToExistingHighlight(hl.id)}
                      disabled={highlightSaving}
                      className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-white/5 transition-colors text-left"
                    >
                      <div className="w-10 h-10 rounded-full overflow-hidden bg-white/10 flex-shrink-0">
                        {hl.cover ? (
                          <img src={hl.cover} alt={hl.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Plus className="w-4 h-4 text-white/40" />
                          </div>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <span className="text-white/90 text-sm block truncate">{hl.name || "Untitled"}</span>
                        <span className="text-white/40 text-xs">{hl.storyCount} {hl.storyCount === 1 ? "story" : "stories"}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
              <div className="border-t border-white/10 pt-3">
                <div className="flex items-center gap-2">
                  <input
                    value={newHighlightName}
                    onChange={e => setNewHighlightName(e.target.value)}
                    placeholder="New highlight name"
                    className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-white/20"
                    onKeyDown={e => { if (e.key === "Enter") createNewHighlightWithStory(); }}
                  />
                  <button
                    onClick={createNewHighlightWithStory}
                    disabled={highlightSaving}
                    className="px-3 py-2 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50"
                  >
                    {highlightSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CreateButtons({ collapsed }: { collapsed: boolean }) {
  const { setShowStoryCreator, setShowCreatePost, setShowCreateArticle, setShowCreateContent } = useContext(StoryContext);
  const { userRole } = useContext(AuthContext);
  const [showMenu, setShowMenu] = useState(false);
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  const canWriteArticles = userRole === "ADMIN" || userRole === "AUTHOR" || userRole === "CIRCLE";
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });

  useEffect(() => {
    if (!showMenu) return;
    function handleClick(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      setShowMenu(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("touchstart", handleClick);
    return () => { document.removeEventListener("mousedown", handleClick); document.removeEventListener("touchstart", handleClick); };
  }, [showMenu]);

  const openMenu = () => {
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPos({ top: rect.top, left: rect.right + 8 });
    }
    setShowMenu(prev => !prev);
  };

  const handleCreateClick = () => {
    if (!isCircle && !canWriteArticles) {
      setShowCreatePost(true);
      return;
    }
    setShowCreateContent(true);
  };

  const menuPortal = showMenu && typeof document !== "undefined" && createPortal(
    <div ref={menuRef} className="fixed z-[100] bg-background rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.12)] border border-subtle overflow-hidden min-w-[140px]" style={{ top: menuPos.top, left: menuPos.left }}>
      <button
        onClick={() => { setShowMenu(false); setShowCreatePost(true); }}
        className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
      >
        <PenLine className="w-[18px] h-[18px] text-muted" />
        <span className="text-sm font-medium">Post</span>
      </button>
      {canWriteArticles && (
        <>
          <div className="h-px bg-subtle" />
          <button
            onClick={() => { setShowMenu(false); setShowCreateArticle(true); }}
            className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
          >
            <FileText className="w-[18px] h-[18px] text-muted" />
            <span className="text-sm font-medium">Article</span>
          </button>
        </>
      )}
      {isCircle && (
        <>
          <div className="h-px bg-subtle" />
          <button
            onClick={() => { setShowMenu(false); setShowStoryCreator(true); }}
            className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
          >
            <CircleDashed className="w-[18px] h-[18px] text-muted" />
            <span className="text-sm font-medium">Story</span>
          </button>
        </>
      )}
    </div>,
    document.body
  );

  // Our own brand colours stay — the filled accent "Create" pill and the
  // bordered "Story" pill are unchanged from before. What was actually broken
  // is the breakpoint: both used to show starting at `lg` (80px rail) sized
  // for `xl` (160px+), so they visibly overflowed and got clipped between the
  // two. Story and the full "Create" pill now wait for xl, same as every
  // other piece of expanded-only content in this rail (the role badges, the
  // Upgrade-to-Circle card, the Studio buttons above are all `hidden xl:...`
  // too — this brings Create/Story in line with that, rather than being the
  // one exception that broke at lg). The lg gap is filled by the same
  // circular FAB already used for the /messages collapsed state, reused
  // rather than inventing a third look for it.
  return (
    <div className="flex flex-col items-center space-y-1.5 mt-3 relative flex-shrink-0 w-full">
      {menuPortal}
      {collapsed ? (
        <button
          ref={buttonRef}
          onClick={handleCreateClick}
          className="w-10 h-10 rounded-full bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-all duration-300 flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-5 h-5" />
        </button>
      ) : (
        <>
          {/* lg icon-only zone: Story used to simply vanish here (hidden until
              xl), while Create got a shortcut — leaving Circle members unable
              to quick-create a story at this width even though they could at
              both narrower (collapsed) and wider (xl). Bordered/hollow, same
              as its full-pill version at xl, so it still reads as the
              secondary action next to Create's filled one. */}
          {isCircle && (
            <button
              onClick={() => { setShowStoryCreator(true); }}
              className="xl:hidden w-10 h-10 rounded-full border border-border text-foreground font-medium hover:bg-surface-raised transition-colors cursor-pointer flex items-center justify-center"
              aria-label="Create a story"
              title="Story"
            >
              <CircleDashed className="w-5 h-5" />
            </button>
          )}
          <button
            ref={buttonRef}
            onClick={handleCreateClick}
            className="xl:hidden w-10 h-10 rounded-full bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-all duration-300 flex items-center justify-center cursor-pointer"
            aria-label="Create"
            title="Create"
          >
            <Plus className="w-5 h-5" />
          </button>

          {isCircle && (
            <button
              onClick={() => { setShowStoryCreator(true); }}
              className="hidden xl:block xl:w-full py-1.5 text-sm rounded-full border border-border text-foreground font-medium hover:bg-surface-raised transition-colors cursor-pointer"
            >
              Story
            </button>
          )}
          <button
            onClick={handleCreateClick}
            className="hidden xl:flex xl:w-full py-1.5 text-sm rounded-full bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-all duration-300 items-center justify-center gap-1.5 cursor-pointer"
          >
            Create
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
}

function LeftSidebar({ setShowCircleUpgrade }: { setShowCircleUpgrade: (show: boolean) => void }) {
  const pathname = usePathname();
  const { isSignedIn, userRole, openAuthModal, currentUserId, userProfile, updateUserProfile, unreadNotifCount, unreadMessagesCount } = useContext(AuthContext);
  const [cropImageSrc, setCropImageSrc] = useState<string | null>(null);
  const { hasActiveStory, setShowStoryViewer, setStoryViewingUserId, setShowStoryCreator, setShowCreatePost } = useContext(StoryContext);
  const [showAvatarMenu, setShowAvatarMenu] = useState(false);
  const avatarMenuRef = useRef<HTMLDivElement>(null);
  const avatarPlusRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!showAvatarMenu) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (avatarMenuRef.current?.contains(target) || avatarPlusRef.current?.contains(target)) return;
      setShowAvatarMenu(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("touchstart", handleOutside);
    return () => { document.removeEventListener("mousedown", handleOutside); document.removeEventListener("touchstart", handleOutside); };
  }, [showAvatarMenu]);
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  const isAuthor = userRole === "AUTHOR";
  const isEditor = userRole === "EDITOR";
  const isUploader = userRole === "UPLOADER";
  const canCreatePost = isCircle;
  const isNormal = userRole === "NORMAL";
  const collapsed = pathname === "/messages";

  const profileHandle = userProfile?.handle?.trim() || "";
  const profileBasePath = profileHandle ? `/${profileHandle}` : "/profile";
  const profileHref = profileHandle ? `/${profileHandle}?from=${encodeURIComponent(pathname)}` : "/profile";
  const navRoutes = navItems.map(item => ({
    ...item,
    href: item.label === "Profile" ? profileHref : item.href,
    active: item.label === "Profile"
      ? (profileHandle ? (pathname === `/${profileHandle}` || pathname.startsWith(`/${profileHandle}/`)) : pathname === "/profile")
      : (item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)),
  }));

  return (
    <>
      {/* The rail is a four-zone column: wordmark, profile header, scrolling
          nav, and a pinned footer. Scrolling used to be on the aside itself,
          which meant a short viewport pushed the create button, theme switch
          and logo below the fold with no way to reach them but scrolling past
          the whole nav. Only the nav scrolls now, so the footer is always on
          screen. */}
      <aside className={`hidden lg:flex flex-col items-center px-2 py-4 border-r border-border overflow-hidden flex-shrink-0 bg-background transition-all duration-300 ease-out ${collapsed ? "w-20" : "lg:w-20 xl:w-72 xl:items-stretch xl:px-4"
        }`}>
        {/* Instagram-reference: the wordmark anchors the TOP of the rail,
            not the bottom — it used to sit at the very end, past everything
            else. Icon alone on the icon-only rail, icon + name at xl, the
            same pairing already used in the mobile header and admin sidebar
            (AlbizLogo + a text label), so this is an existing pattern, not a
            new one. Links home like Instagram's own logo does. */}
        <Link
          href="/"
          className={`flex items-center gap-2 mb-4 flex-shrink-0 ${collapsed ? "" : "xl:self-stretch xl:px-2"}`}
          aria-label="Albiz home"
        >
          <AlbizLogo size={28} />
          {!collapsed && <span className="hidden xl:block text-lg font-bold text-foreground">Albiz</span>}
        </Link>

        {isSignedIn && isCircle ? (
          <>
            <div className="flex flex-col items-center mb-3 flex-shrink-0">
              <div className="relative mb-2">
                {hasActiveStory ? (
                  <div>
                    <button onClick={() => { setStoryViewingUserId(currentUserId); setShowStoryViewer(true); }} className="cursor-pointer">
                      <div className={`story-ring-wrapper ${collapsed ? "w-12 h-12" : "w-12 h-12 xl:w-16 xl:h-16"}`}>
                        <div className="story-ring-gradient" />
                        <div className="story-ring-gap" />
                        <div className={`rounded-full overflow-hidden relative ${collapsed ? "w-12 h-12" : "w-12 h-12 xl:w-16 xl:h-16"}`}>
                          <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                        </div>
                      </div>
                    </button>
                    {/* UX-32: a full-size "change profile picture" overlay used
                        to sit on top of this button, so tapping your own avatar
                        opened a file picker and your active story could not be
                        opened at all. Upload now lives on the "+" menu. */}
                  </div>
                ) : (
                  <div>
                    {/* UX-32: clicking your own picture opens your profile.
                        Uploading a new one is on the "+" control beside it and
                        in Settings. */}
                    <Link
                      href={profileHref}
                      className={`block rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer ${collapsed ? "w-12 h-12" : "w-12 h-12 xl:w-16 xl:h-16"}`}
                      title="View your profile"
                    >
                      <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                    </Link>
                  </div>
                )}
                {!collapsed && (
                  <div className="hidden xl:flex absolute -bottom-0.5 -right-0.5 z-10">
                    <button
                      ref={avatarPlusRef}
                      onClick={(e) => { e.stopPropagation(); setShowAvatarMenu(prev => !prev); }}
                      className="w-5 h-5 rounded-full bg-accent flex items-center justify-center hover:bg-accent-hover transition-colors cursor-pointer ring-[1.5px] ring-background shadow-sm"
                    >
                      <Plus className="w-3 h-3 text-white" />
                    </button>
                    {showAvatarMenu && (
                      <div ref={avatarMenuRef} className="absolute top-full left-1/2 -translate-x-1/2 mt-2 bg-background rounded-2xl shadow-[0_4px_24px_rgba(0,0,0,0.12)] border border-subtle overflow-hidden min-w-[150px] z-50">
                        <button
                          onClick={() => { setShowAvatarMenu(false); setShowCreatePost(true); }}
                          className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <PenLine className="w-[15px] h-[15px] text-muted" />
                          <span className="text-sm font-medium">Post</span>
                        </button>
                        <div className="h-px bg-subtle" />
                        <button
                          onClick={() => { setShowAvatarMenu(false); setShowStoryCreator(true); }}
                          className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <CircleDashed className="w-[15px] h-[15px] text-muted" />
                          <span className="text-sm font-medium">Story</span>
                        </button>
                        <div className="h-px bg-subtle" />
                        {/* UX-32: the avatar itself now navigates, so the
                            upload path moves here. Same hidden input and crop
                            flow as before. */}
                        <button
                          onClick={() => { setShowAvatarMenu(false); document.getElementById("avatar-upload-circle")?.click(); }}
                          className="flex items-center gap-3 w-full px-4 py-3 text-foreground hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <ImagePlus className="w-[15px] h-[15px] text-muted" />
                          <span className="text-sm font-medium">Change photo</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
                <input
                  id="avatar-upload-circle"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    const input = e.target;
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setCropImageSrc(reader.result as string);
                      input.value = "";
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </div>
              {!collapsed && (
                <>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span className="font-semibold">{userProfile?.name || "User"}</span>
                    {userProfile?.verified && <VerifiedBadge />}
                  </div>
                  <span className="hidden xl:block text-muted text-sm">{userProfile?.title}</span>
                </>
              )}
            </div>
            {!collapsed && (
              <div className="hidden xl:flex items-center justify-center gap-3 mb-3 flex-shrink-0">
                {/* Was bg-[#FFF0F0] — a near-white pink that stayed light under
                    the dark theme, leaving a glowing pill in the rail.
                    --accent-tint is the token for exactly this and is defined
                    for both themes. */}
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-tint text-accent text-xs font-semibold leading-none"><AlbizLogo size={10} /> Circle</span>
                <span className="w-px h-4 bg-border" />
                <button
                  onClick={() => { if (hasActiveStory) { setStoryViewingUserId(currentUserId); setShowStoryViewer(true); } }}
                  disabled={!hasActiveStory}
                  className={`text-sm leading-none transition-colors ${hasActiveStory ? "text-muted hover:text-foreground cursor-pointer" : "text-muted cursor-not-allowed"}`}
                >My Stories</button>
              </div>
            )}
          </>
        ) : isSignedIn && isNormal ? (
          <>
            <div className="flex flex-col items-center mb-3 flex-shrink-0">
              <div className="relative mb-2">
                {/* UX-32: the NORMAL-member sidebar had the same problem as the
                    Circle one — a 96px avatar whose only action was a file
                    picker. It navigates to the profile now (as the AUTHOR
                    branch below already did), with upload on its own control. */}
                <Link
                  href={profileHref}
                  className={`block w-12 h-12 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer ${collapsed ? "" : "xl:w-16 xl:h-16"}`}
                  title="View your profile"
                >
                  <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                </Link>
                {!collapsed && (
                  <button
                    onClick={(e) => { e.stopPropagation(); document.getElementById("avatar-upload")?.click(); }}
                    className="hidden xl:flex absolute bottom-1 -right-1 z-10 w-7 h-7 rounded-full bg-accent items-center justify-center hover:bg-accent-hover transition-colors cursor-pointer ring-2 ring-background shadow-md"
                    title="Change photo"
                    aria-label="Change your profile photo"
                  >
                    <ImagePlus className="w-4 h-4 text-white" />
                  </button>
                )}
                <input
                  id="avatar-upload"
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    const input = e.target;
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      setCropImageSrc(reader.result as string);
                      input.value = "";
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </div>
              {!collapsed && (
                <>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span className="font-semibold text-sm">{userProfile?.name || "User"}</span>
                  </div>
                  {userProfile?.title && <span className="hidden xl:block text-muted text-xs">{userProfile.title}</span>}
                  <span className="hidden xl:inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-card text-muted text-[10px] font-medium">
                    Free account
                  </span>
                </>
              )}
            </div>
            {!collapsed && (
              <div className="hidden xl:block mx-3 mb-4">
                <div className="rounded-xl border border-border p-3 bg-surface-raised">
                  <p className="text-xs text-muted-strong mb-2">Unlock messaging, analytics, and more</p>
                  <UpgradeUnlessPending>
                    <button
                      onClick={() => setShowCircleUpgrade(true)}
                      className="w-full py-1.5 rounded-full bg-accent-strong text-white text-xs font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer"
                    >
                      Upgrade to Circle
                    </button>
                  </UpgradeUnlessPending>
                </div>
              </div>
            )}
          </>
        ) : isSignedIn && isAuthor ? (
          <>
            <div className="flex flex-col items-center mb-3 flex-shrink-0">
              <div className="relative mb-2">
                <Link href="/authors">
                  <div className={`w-12 h-12 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer hover:ring-accent/40 ${collapsed ? "" : "xl:w-16 xl:h-16"}`}>
                    <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                  </div>
                </Link>
              </div>
              {!collapsed && (
                <>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span className="font-semibold text-sm">{userProfile?.name || "Author"}</span>
                  </div>
                  {userProfile?.title && <span className="hidden xl:block text-muted text-xs">{userProfile.title}</span>}
                  <span className="hidden xl:inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#F5F3FF] text-[#8B5CF6] text-[10px] font-medium">
                    Author
                  </span>
                </>
              )}
            </div>
            {!collapsed && (
              <div className="hidden xl:block mx-3 mb-4">
                <Link
                  href="/authors"
                  className="flex items-center justify-center gap-2 w-full py-1.5 rounded-full bg-accent-strong text-white text-xs font-medium hover:bg-accent-strong-hover transition-colors"
                >
                  <PenLine className="w-3 h-3" />
                  Author Studio
                </Link>
              </div>
            )}
          </>
        ) : isSignedIn && isEditor ? (
          <>
            <div className="flex flex-col items-center mb-3 flex-shrink-0">
              <div className="relative mb-2">
                <Link href="/editor">
                  <div className={`w-12 h-12 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer hover:ring-[#0EA5E9]/40 ${collapsed ? "" : "xl:w-16 xl:h-16"}`}>
                    <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                  </div>
                </Link>
              </div>
              {!collapsed && (
                <>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span className="font-semibold text-sm">{userProfile?.name || "Editor"}</span>
                  </div>
                  {userProfile?.title && <span className="hidden xl:block text-muted text-xs">{userProfile.title}</span>}
                  <span className="hidden xl:inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#F0F9FF] text-[#0EA5E9] text-[10px] font-medium">
                    Editor
                  </span>
                </>
              )}
            </div>
            {!collapsed && (
              <div className="hidden xl:block mx-3 mb-4">
                <Link
                  href="/editor"
                  className="flex items-center justify-center gap-2 w-full py-1.5 rounded-full bg-[#0EA5E9] text-white text-xs font-medium hover:bg-[#0284c7] transition-colors"
                >
                  <PenLine className="w-3 h-3" />
                  Editor Studio
                </Link>
              </div>
            )}
          </>
        ) : isSignedIn && isUploader ? (
          /* UX-20 follow-up: UPLOADER had no branch at all, so it fell through
             to the signed-out block below and a signed-in uploader was shown
             "Not signed in" plus Sign in / Sign up buttons — permanently, not
             as a flash. Mirrors the EDITOR branch, pointing at /uploader. */
          <>
            <div className="flex flex-col items-center mb-3 flex-shrink-0">
              <div className="relative mb-2">
                <Link href="/uploader">
                  <div className={`w-12 h-12 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer hover:ring-[#8B5CF6]/40 ${collapsed ? "" : "xl:w-16 xl:h-16"}`}>
                    <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
                  </div>
                </Link>
              </div>
              {!collapsed && (
                <>
                  <div className="hidden xl:flex items-center gap-1.5">
                    <span className="font-semibold text-sm">{userProfile?.name || "Uploader"}</span>
                  </div>
                  {userProfile?.title && <span className="hidden xl:block text-muted text-xs">{userProfile.title}</span>}
                  <span className="hidden xl:inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#F5F3FF] text-[#7C3AED] text-[10px] font-medium">
                    Uploader
                  </span>
                </>
              )}
            </div>
            {!collapsed && (
              <div className="hidden xl:block mx-3 mb-4">
                <Link
                  href="/uploader"
                  className="flex items-center justify-center gap-2 w-full py-1.5 rounded-full bg-[#7C3AED] text-white text-xs font-medium hover:bg-[#6D28D9] transition-colors"
                >
                  <Play className="w-3 h-3" />
                  Uploader Studio
                </Link>
              </div>
            )}
          </>
        ) : isSignedIn ? (
          /* Any signed-in role without a branch of its own: show who they are
             and a way to their profile. Never the signed-out block. */
          <div className="flex flex-col items-center mb-3 flex-shrink-0">
            <div className="relative mb-2">
              <Link
                href={profileHref}
                className={`block w-12 h-12 rounded-full overflow-hidden ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 cursor-pointer ${collapsed ? "" : "xl:w-16 xl:h-16"}`}
                title="View your profile"
              >
                <Avatar src={userProfile?.avatar} name={userProfile?.name} size={96} className="!w-full !h-full" />
              </Link>
            </div>
            {!collapsed && (
              <div className="hidden xl:flex flex-col items-center gap-0.5">
                <span className="font-semibold text-sm">{userProfile?.name || "Your account"}</span>
                {userProfile?.title && <span className="text-muted text-xs">{userProfile.title}</span>}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center mb-3 flex-shrink-0">
            <div className="relative mb-2 cursor-pointer" onClick={() => openAuthModal("signin")}>
              <div className={`w-12 h-12 rounded-full bg-subtle ring-2 ring-border ring-offset-2 ring-offset-background transition-all duration-300 flex items-center justify-center hover:ring-accent/40 ${collapsed ? "" : "xl:w-16 xl:h-16"}`}>
                <User className={`text-muted ${collapsed ? "w-5 h-5" : "w-5 h-5 xl:w-10 xl:h-10"}`} />
              </div>
            </div>
            {!collapsed && (
              <div className="hidden xl:flex flex-col items-center gap-2 mt-1">
                <span className="text-sm text-muted">Not signed in</span>
                <div className="flex gap-2">
                  <button onClick={() => openAuthModal("signin")} className="px-4 py-1.5 rounded-full bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer">Sign in</button>
                  <button onClick={() => openAuthModal("signup")} className="px-4 py-1.5 rounded-full border border-border text-foreground text-sm font-medium hover:bg-surface-raised transition-colors cursor-pointer">Sign up</button>
                </div>
              </div>
            )}
          </div>
        )}

        <nav className="sidebar-nav-scroll flex flex-col items-center space-y-0.5 pt-2.5 pb-2.5 flex-1 min-h-0 overflow-y-auto" style={{maskImage:'linear-gradient(to bottom,transparent 0,#000 8px,#000 calc(100% - 8px),transparent 100%)',WebkitMaskImage:'linear-gradient(to bottom,transparent 0,#000 8px,#000 calc(100% - 8px),transparent 100%)'}}>
          {navRoutes.map((item) => {
            if (!isCircle && (item.label === "Messages" || item.label === "Profile" || item.label === "Analytics")) return null;
            if (!isSignedIn && (item.label === "Saved" || item.label === "Settings" || item.label === "Notifications")) return null;
            const isNotif = item.label === "Notifications";
            const isMessagesLink = item.label === "Messages";
            const showDot = (isNotif && unreadNotifCount > 0) || (isMessagesLink && unreadMessagesCount > 0);
            return (
              <Link
                key={item.label}
                href={item.href}
                // UX-27: the visible label is `hidden xl:block`, so between md
                // and xl this rail is icon-only with no accessible name at all.
                aria-label={
                  isNotif && unreadNotifCount > 0 ? `${item.label}, ${unreadNotifCount} unread`
                    : isMessagesLink && unreadMessagesCount > 0 ? `${item.label}, unread`
                      : item.label
                }
                aria-current={item.active ? "page" : undefined}
                // xl:w-full rather than a second hardcoded xl:w-40: the rail is
                // items-stretch at xl, so a full-width row lines its left edge
                // up with the Story/Create buttons by construction instead of
                // relying on two independent width values staying equal.
                className={`w-10 flex items-center justify-center gap-2.5 p-1.5 rounded-full transition-all duration-200 ${collapsed ? "" : "xl:w-full xl:justify-start xl:px-4 xl:py-1.5"
                  } ${item.active ? "bg-subtle text-foreground" : "text-muted-strong hover:bg-surface-raised hover:text-foreground"}`}
              >
                <div className={showDot ? "relative" : undefined}>
                  {/* Instagram-reference: the active route's icon goes bold
                      rather than relying on the background tint alone —
                      the same strokeWidth convention the mobile bottom nav
                      already uses (pathname === "/" ? 2.5 : 2). */}
                  <item.icon className="w-5 h-5 flex-shrink-0" strokeWidth={item.active ? 2.5 : 2} />
                  {showDot && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent" />}
                </div>
                {!collapsed && <span className={`hidden xl:block text-sm ${item.active ? "font-bold" : "font-medium"}`}>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        {canCreatePost && (
          <CreateButtons collapsed={collapsed} />
        )}


        {/* The nav's flex-1 now takes the slack that this spacer used to. The
            wordmark moved to the top of the rail (Instagram-reference), so
            this footer is just the one settings-style row left behind it —
            a border-top divider stands in for Instagram's own separation
            between its nav list and its "More" row. */}
        <div className="flex flex-col items-center flex-shrink-0 mt-2 pt-3 border-t border-subtle w-full" />

      </aside>
      <AvatarCropModal
        isOpen={!!cropImageSrc}
        imageSrc={cropImageSrc}
        onClose={() => setCropImageSrc(null)}
        onCropComplete={async (blob) => {
          const file = new File([blob], "avatar.jpg", { type: "image/jpeg" });
          const uploadRes = await api.uploadAvatar(file);
          if (uploadRes.url) {
            await api.updateAvatar(uploadRes.url);
            if (userProfile) {
              updateUserProfile({ ...userProfile, avatar: uploadRes.url });
            }
          }
        }}
      />
    </>
  );
}

// UX-28: the mobile header showed only a logo and two icons, so no route in the
// app announced where you were — and with the bottom nav unlabelled too (UX-27),
// a phone user had nothing to orient by. Anything not matched here is the
// single-segment /[handle] profile route.
const MOBILE_ROUTE_TITLES: [string, string][] = [
  ["/explore/suggested", "Suggested"],
  ["/explore", "Explore"],
  ["/circle", "Circle"],
  ["/shorts", "Shorts"],
  ["/messages", "Messages"],
  ["/notifications", "Notifications"],
  ["/saved", "Saved"],
  ["/analytics", "Analytics"],
  ["/settings", "Settings"],
  ["/profile", "Profile"],
  ["/hashtag", "Hashtag"],
];

function mobileRouteTitle(pathname: string): string {
  // "Home" here matches the bottom-nav label, because on a phone the header and
  // the nav are on screen together. The desktop sidebar still reads
  // "Activities" (from navItems) and is never shown alongside the bottom nav,
  // so the two never contradict each other on one screen. Whether the feed
  // should be called Activities or Home at all is a naming decision for the
  // product owner — see the open questions in docs/phase-completion-plan.md.
  if (pathname === "/") return "Home";
  const hit = MOBILE_ROUTE_TITLES.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  return hit ? hit[1] : "Profile";
}

function MobileHeader({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { isSignedIn, userRole, openAuthModal, unreadNotifCount } = useContext(AuthContext);
  const pathname = usePathname();
  const isSettings = pathname === "/settings";
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  const [hideForChat, setHideForChat] = useState(false);

  useEffect(() => {
    const handleHide = (e: any) => setHideForChat(e.detail);
    window.addEventListener('albiz-chat-visibility', handleHide);
    return () => window.removeEventListener('albiz-chat-visibility', handleHide);
  }, []);

  if (hideForChat) return null;

  return (
    <header className="lg:hidden flex-shrink-0 z-40 bg-background/95 backdrop-blur-md border-b border-subtle px-4 h-12 pt-safe relative flex items-center justify-between">
      <div className="flex items-center gap-2.5 z-10 min-w-0">
        <button
          onClick={onOpenDrawer}
          aria-label="Open navigation menu"
          className="p-1 -ml-1 rounded-full hover:bg-card active:scale-95 transition-all min-touch-target"
        >
          <AlbizLogo size={24} />
        </button>
        <span className="text-[15px] font-semibold text-foreground truncate">{mobileRouteTitle(pathname)}</span>
      </div>
      <div className="flex items-center gap-0.5 z-10">


        {isSignedIn && (
          <Link
            href="/notifications"
            aria-label={unreadNotifCount > 0 ? `Notifications, ${unreadNotifCount} unread` : "Notifications"}
            className="relative p-2 hover:bg-card rounded-full min-touch-target"
          >
            <Bell className="w-[18px] h-[18px] text-muted-strong" />
            {/* UX-28: unreadNotifCount was already polled and held in context,
                and the desktop sidebar rendered it — mobile just dropped it.
                #D12B2B rather than #F44444: white on the brand red is 3.6:1,
                below AA, and this label is 10px. */}
            {unreadNotifCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-0.5 right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-accent-strong text-white text-[10px] font-bold leading-[16px] text-center"
              >
                {unreadNotifCount > 99 ? "99+" : unreadNotifCount}
              </span>
            )}
          </Link>
        )}
        {isSignedIn && !isSettings && <Link href="/settings" aria-label="Settings" className="p-2 hover:bg-card rounded-full min-touch-target"><Settings className="w-[18px] h-[18px] text-muted-strong" /></Link>}
        {/* UX-17: a permanent, non-blocking way in, now that the automatic
            sign-in modal is gone. The drawer and bottom-nav avatar still work. */}
        {!isSignedIn && (
          <button
            onClick={() => openAuthModal("signin")}
            className="ml-1 px-3.5 h-8 rounded-full border border-border bg-background text-[13px] font-semibold text-foreground hover:bg-surface-raised active:scale-95 transition-all"
          >
            Sign in
          </button>
        )}
      </div>
    </header>
  );
}

function MobileDrawer({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const { userRole, isSignedIn, openAuthModal, userProfile } = useContext(AuthContext);
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";

  const isNormal = userRole === "NORMAL";

  // UX-31: items NOT already in this role's bottom nav.
  // The list used to be hardcoded as ["Activities", "Explore", "Messages",
  // "Profile"], which is only correct for a Circle member: a NORMAL user saw
  // Shorts, Circle and Saved in both the drawer and the bottom nav, and had
  // Messages hidden from the drawer even though it is not in their bottom nav
  // either. Deriving it from the shared definition fixes both directions.
  const bottomNavLabels = useMemo(
    () => new Set(bottomNavEntries({ isCircle, isSignedIn }).map(entry => entry.label)),
    [isCircle, isSignedIn]
  );
  const drawerItems = navItems.filter((item) => {
    if (bottomNavLabels.has(item.label)) return false;
    // Role-gated routes, mirroring the desktop sidebar: a role must not reach
    // a route here that it cannot reach anywhere else.
    if (!isCircle && (item.label === "Analytics" || item.label === "Messages")) return false;
    if (!isSignedIn && (item.label === "Saved" || item.label === "Settings" || item.label === "Notifications" || item.label === "Profile")) return false;
    return true;
  });

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="lg:hidden fixed inset-0 z-[60] bg-black/40 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", stiffness: 400, damping: 40 }}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ right: 0, left: 0.5 }}
            onDragEnd={(e, { offset, velocity }) => {
              if (offset.x < -50 || velocity.x < -500) {
                onClose();
              }
            }}
            className="lg:hidden fixed top-0 left-0 bottom-0 w-[280px] max-w-[85vw] bg-background z-[70] shadow-2xl flex flex-col pt-safe overflow-hidden"
          >
            <div className="p-5 border-b border-subtle flex flex-col gap-4">
              <div className="flex items-start justify-between">
                <Avatar src={userProfile?.avatar} name={userProfile?.name} size={56} className="ring-2 ring-accent ring-offset-2 ring-offset-background" />
                <button onClick={onClose} className="p-2 -mr-2 text-muted hover:text-foreground transition-colors rounded-full hover:bg-card">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-[17px] text-foreground">{userProfile?.name || "Welcome"}</span>
                  {userProfile?.verified && <VerifiedBadge />}
                </div>
                {userProfile?.handle && <span className="text-muted text-[15px]">@{userProfile.handle}</span>}
              </div>
            </div>

            <nav className="flex-1 overflow-y-auto py-3 px-3 flex flex-col gap-1">
              {/* UX-31: now that the drawer no longer repeats the bottom nav,
                  an anonymous visitor has nothing left to list — say why
                  instead of leaving an empty panel above the sign-in buttons. */}
              {drawerItems.length === 0 && !isSignedIn && (
                <p className="px-4 py-3 text-[14px] leading-relaxed text-muted-strong">
                  Sign in to reach your notifications, saved posts and settings.
                </p>
              )}
              {drawerItems.map((item) => {
                const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={onClose}
                    className={`flex items-center gap-4 px-4 py-3.5 rounded-xl transition-all duration-200 active:scale-[0.98] ${isActive ? "bg-card text-foreground" : "text-muted-strong hover:bg-surface-raised hover:text-foreground"
                      }`}
                  >
                    <item.icon className="w-[22px] h-[22px] flex-shrink-0" strokeWidth={isActive ? 2.5 : 2} />
                    <span className={`text-[16px] ${isActive ? "font-bold" : "font-medium"}`}>{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {!isSignedIn && (
              <div className="p-4 border-t border-subtle flex flex-col gap-3">
                <button onClick={() => { onClose(); openAuthModal("signin"); }} className="w-full py-3 rounded-full bg-accent-strong text-white font-bold text-[15px] active:scale-95 transition-all">Sign in</button>
                <button onClick={() => { onClose(); openAuthModal("signup"); }} className="w-full py-3 rounded-full border border-border text-foreground font-bold text-[15px] active:scale-95 transition-all hover:bg-surface-raised">Sign up</button>
              </div>
            )}
            {isSignedIn && isNormal && (
              <div className="p-4 border-t border-subtle">
                <div className="rounded-xl border border-border p-3 bg-surface-raised">
                  <p className="text-xs text-muted-strong mb-2 font-medium">Unlock messaging, analytics, and more</p>
                  <UpgradeUnlessPending>
                    <button
                      onClick={() => { onClose(); window.dispatchEvent(new Event("albiz-circle-upgrade")); }}
                      className="w-full py-2 rounded-full bg-accent-strong text-white text-xs font-bold hover:bg-accent-strong-hover active:scale-95 transition-all"
                    >
                      Upgrade to Circle
                    </button>
                  </UpgradeUnlessPending>
                </div>
              </div>
            )}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function SwipeablePageContainer({ children, isCircle, isSignedIn, profileHref: profileBasePath }: any) {
  const pathname = usePathname();
  const router = useRouter();
  const controls = useAnimation();
  const x = useMotionValue(0);
  const [isMobile, setIsMobile] = useState(false);

  const lastPathname = useRef(pathname);
  const swipeDirection = useRef(0); // -1 = sliding left (next), 1 = sliding right (prev)
  const navigatingViaSwipe = useRef(false); // guard against competing navigations

  useEffect(() => {
    setIsMobile(isNative || window.innerWidth < 1024);
  }, []);

  // When pathname changes, animate the new page in from the correct side
  useEffect(() => {
    if (pathname !== lastPathname.current) {
      // Always reset the MotionValue to prevent stale x offset
      x.set(0);

      if (swipeDirection.current === -1) {
        // Came from a left swipe (next tab), so new page enters from the right
        controls.set({ x: window.innerWidth });
        controls.start({ x: 0, transition: { type: "spring", stiffness: 400, damping: 40 } });
      } else if (swipeDirection.current === 1) {
        // Came from a right swipe (prev tab), so new page enters from the left
        controls.set({ x: -window.innerWidth });
        controls.start({ x: 0, transition: { type: "spring", stiffness: 400, damping: 40 } });
      } else {
        // Regular click navigation — ensure immediate positioning
        controls.set({ x: 0 });
      }
      lastPathname.current = pathname;
      swipeDirection.current = 0; // reset
      navigatingViaSwipe.current = false; // unlock
    }
  }, [pathname, controls, x]);

  // Build the swipeable routes array.
  // UX-31: same shared definition as the bottom nav and the drawer, so the
  // swipe order can never disagree with the tabs the user can see.
  const getRoutes = () =>
    bottomNavEntries({ isCircle, isSignedIn, profileHref: profileBasePath }).map(entry => entry.href);

  // Find the current route index in the swipeable routes array
  const findRouteIndex = (routes: string[]) => {
    if (pathname === "/") return 0;
    if (pathname.startsWith("/explore")) return 1;
    if (pathname.startsWith("/circle")) return routes.indexOf("/circle");
    if (pathname.startsWith("/shorts")) return routes.indexOf("/shorts");
    if (pathname.startsWith("/messages")) return routes.indexOf("/messages");
    if (pathname.startsWith("/saved")) return routes.indexOf("/saved");
    // Profile: match exact or startsWith for sub-routes like /{handle}/followers
    if (profileBasePath && profileBasePath !== "/profile" && pathname.startsWith(profileBasePath)) {
      return routes.indexOf(profileBasePath);
    }
    if (pathname === profileBasePath) return routes.indexOf(profileBasePath);
    return -1;
  };

  const handleDragEnd = async (e: any, info: any) => {
    // If a swipe navigation is already in progress, ignore
    if (navigatingViaSwipe.current) {
      controls.start({ x: 0, transition: { type: "spring", stiffness: 400, damping: 40 } });
      return;
    }

    const threshold = window.innerWidth * 0.25; // 25% of screen width to trigger
    const velocityThreshold = 500;
    const isSwipeLeft = info.offset.x < -threshold || info.velocity.x < -velocityThreshold;
    const isSwipeRight = info.offset.x > threshold || info.velocity.x > velocityThreshold;

    if (!isSwipeLeft && !isSwipeRight) {
      // Snap back — reset both controls and MotionValue
      x.set(0);
      controls.start({ x: 0, transition: { type: "spring", stiffness: 400, damping: 40 } });
      return;
    }

    const routes = getRoutes();
    const currentIndex = findRouteIndex(routes);

    if (currentIndex === -1) {
      x.set(0);
      controls.start({ x: 0, transition: { type: "spring", stiffness: 300, damping: 30 } });
      return;
    }

    let targetRoute = null;
    if (isSwipeLeft && currentIndex < routes.length - 1) targetRoute = routes[currentIndex + 1];
    if (isSwipeRight && currentIndex > 0) targetRoute = routes[currentIndex - 1];

    if (!targetRoute) {
      // Snap back if we are at the end/beginning
      x.set(0);
      controls.start({ x: 0, transition: { type: "spring", stiffness: 300, damping: 30 } });
      return;
    }

    // Lock to prevent competing navigations
    navigatingViaSwipe.current = true;

    // Prefetch target route
    haptic.light();
    router.prefetch(targetRoute);

    // Record direction for the incoming page animation
    swipeDirection.current = isSwipeLeft ? -1 : 1;

    // Animate current page off screen horizontally
    const screenWidth = window.innerWidth;
    await controls.start({
      x: isSwipeLeft ? -screenWidth : screenWidth,
      transition: { type: "spring", stiffness: 400, damping: 40 }
    });

    // Actually navigate (lock is released when pathname changes in the useEffect above)
    router.push(targetRoute);
  };

  const touchStartX = useRef(0);
  const touchStartY = useRef(0);
  const isDragging = useRef(false);

  const handleTouchStart = (e: React.TouchEvent) => {
    // Don't start new gestures while a swipe navigation is in progress
    if (navigatingViaSwipe.current) return;
    touchStartX.current = e.touches[0].clientX;
    touchStartY.current = e.touches[0].clientY;
    isDragging.current = false;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (navigatingViaSwipe.current) return;
    if (!touchStartX.current) return;
    const deltaX = e.touches[0].clientX - touchStartX.current;
    const deltaY = e.touches[0].clientY - touchStartY.current;

    // If scrolling vertically more than horizontally, ignore swipe
    if (Math.abs(deltaY) > Math.abs(deltaX)) return;

    // Stop propagation if inside a horizontal scrolling container
    let target = e.target as HTMLElement | null;
    while (target && target !== document.body) {
      if (target.scrollWidth > target.clientWidth) {
        const overflowX = window.getComputedStyle(target).overflowX;
        if (overflowX === 'auto' || overflowX === 'scroll') return;
      }
      const zIndex = window.getComputedStyle(target).zIndex;
      if (zIndex && zIndex !== 'auto' && parseInt(zIndex) >= 50) return;
      target = target.parentElement;
    }

    isDragging.current = true;
    x.set(deltaX);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!isDragging.current) return;
    isDragging.current = false;
    const deltaX = x.get();
    const velocityX = deltaX * 2; // rough estimation for velocity
    handleDragEnd(e, { offset: { x: deltaX }, velocity: { x: velocityX } });
  };

  if (!isMobile) return <>{children}</>;

  return (
    <motion.div
      animate={controls}
      style={{ x, width: "100%", height: "100%", touchAction: "pan-y" }}
      className="flex-1 min-w-0 min-h-0 w-full max-w-full bg-background relative flex flex-col"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {children}
    </motion.div>
  );
}

function MobileBottomNav() {
  const pathname = usePathname();
  const { userRole, isSignedIn, openAuthModal, userProfile, unreadMessagesCount } = useContext(AuthContext);
  const { setShowCreateContent } = useContext(StoryContext);
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  // UX-31: the slots below are driven by the shared role-aware definition in
  // app/lib/data.ts, so the drawer, the swipe order and this nav can no longer
  // drift apart. The centre FAB is not a route and so is not in the list.
  const navLabels = useMemo(
    () => new Set(bottomNavEntries({ isCircle, isSignedIn }).map(entry => entry.label)),
    [isCircle, isSignedIn]
  );
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const check = () => {
      const isNative = document.documentElement.classList.contains('native-app');
      setVisible(isNative || window.innerWidth < 1024);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const [hideForChat, setHideForChat] = useState(false);

  useEffect(() => {
    const handleHide = (e: any) => setHideForChat(e.detail);
    window.addEventListener('albiz-chat-visibility', handleHide);
    return () => window.removeEventListener('albiz-chat-visibility', handleHide);
  }, []);

  if (!visible || hideForChat) return null;

  const trimmedHandle = userProfile?.handle?.trim();
  const profileHref = trimmedHandle ? `/${trimmedHandle}` : "/profile";
  const profileActive = trimmedHandle
    ? pathname === `/${trimmedHandle}` || pathname.startsWith(`/${trimmedHandle}/`)
    : pathname === "/profile";

  // UX-27: these were icon-only, with no text and no accessible name — five
  // unlabelled glyphs, one of which (a heartbeat line) stood for Home. The
  // label doubles as the accessible name, and aria-current exposes the active
  // tab. Inactive colour moved from #a3a3a3 (2.5:1 on white, below the WCAG AA
  // floor) to #737373 (4.7:1); lucide icons inherit currentColor, so this
  // lifts the icon contrast too.
  const navLink = (href: string, icon: any, active: boolean, label: string, showDot?: boolean) => (
    <Link
      href={href}
      aria-label={showDot ? `${label}, unread` : label}
      aria-current={active ? "page" : undefined}
      onClick={() => haptic.light()}
      className={`flex flex-col items-center justify-center gap-[3px] transition-colors active:scale-90 min-touch-target ${active ? "text-foreground" : "text-muted"}`}
    >
      <div className={showDot ? "relative" : undefined}>
        {icon}
        {showDot && <span aria-hidden="true" className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-accent" />}
      </div>
      <span className={`text-[11px] leading-none ${active ? "font-bold" : "font-medium"}`}>{label}</span>
    </Link>
  );

  return (
    <nav className="lg:hidden flex-shrink-0 bg-background/95 backdrop-blur-md border-t border-subtle z-[45] pb-safe">
      <div className="flex items-center justify-between px-2 h-[62px] relative">
        <div className="flex-1 flex justify-center">
          {navLink("/", <Home className="w-[23px] h-[23px]" strokeWidth={pathname === "/" ? 2.5 : 2} />, pathname === "/", "Home")}
        </div>
        <div className="flex-1 flex justify-center">
          {navLink("/explore", <Search className="w-[23px] h-[23px]" strokeWidth={pathname.startsWith("/explore") ? 2.5 : 2} />, pathname.startsWith("/explore"), "Explore")}
        </div>

        {/* Center Item: FAB for Circle, Circle icon for others */}
        {/* UX-30: the FAB used to render an inline Post/Article/Story menu
            behind `showCreateMenu`, but nothing ever set that flag — the menu,
            its rotate-45 icon animation and its outside-tap dismiss handler
            were unreachable. `CreateContentModal` is the one create affordance
            here; the dead menu is gone rather than wired up, so there is a
            single create surface on mobile. */}
        <div className="flex-1 flex justify-center relative">
          {isCircle ? (
            <button
              onClick={() => {
                setShowCreateContent(true);
              }}
              aria-label="Create a post, article or story"
              className="w-[48px] h-[48px] rounded-full bg-gradient-to-br from-accent to-[#ff6b6b] flex items-center justify-center shadow-lg shadow-accent/30 active:scale-95 transition-transform text-white -mt-5 ring-[3px] ring-background"
            >
              <Plus className="w-6 h-6" strokeWidth={2.5} />
            </button>
          ) : (
            navLabels.has("Circle") &&
            navLink("/circle", <Users className="w-[23px] h-[23px]" strokeWidth={pathname.startsWith("/circle") ? 2.5 : 2} />, pathname.startsWith("/circle"), "Circle")
          )}
        </div>

        {/* Shorts Item: For normal and anonymous users */}
        {navLabels.has("Shorts") && (
          <div className="flex-1 flex justify-center">
            {navLink("/shorts", <Play className="w-[23px] h-[23px]" strokeWidth={pathname.startsWith("/shorts") ? 2.5 : 2} />, pathname.startsWith("/shorts"), "Shorts")}
          </div>
        )}

        {/* 5th Item: Messages for Circle, Saved for Normal */}
        {(navLabels.has("Messages") || navLabels.has("Saved")) && (
          <div className="flex-1 flex justify-center">
            {navLabels.has("Messages") ? (
              navLink("/messages", <Mail className="w-[23px] h-[23px]" strokeWidth={pathname.startsWith("/messages") ? 2.5 : 2} />, pathname.startsWith("/messages"), "Messages", unreadMessagesCount > 0)
            ) : (
              navLink("/saved", <Bookmark className="w-[23px] h-[23px]" strokeWidth={pathname.startsWith("/saved") ? 2.5 : 2} />, pathname.startsWith("/saved"), "Saved")
            )}
          </div>
        )}
        <div className="flex-1 flex justify-center">
          {isSignedIn ? (
            <Link
              href={profileHref}
              aria-label="Your profile"
              aria-current={profileActive ? "page" : undefined}
              onClick={() => haptic.light()}
              className={`flex flex-col items-center justify-center gap-[3px] active:scale-90 transition-transform ${profileActive ? "text-foreground" : "text-muted"}`}
            >
              <Avatar src={userProfile?.avatar} name={userProfile?.name} alt="" size={23} className={profileActive ? "ring-2 ring-foreground ring-offset-1" : "ring-1 ring-border"} />
              <span className={`text-[11px] leading-none ${profileActive ? "font-bold" : "font-medium"}`}>You</span>
            </Link>
          ) : (
            <button
              onClick={() => { haptic.light(); openAuthModal("signin"); }}
              aria-label="Sign in"
              className="flex flex-col items-center justify-center gap-[3px] text-muted active:scale-90 transition-transform"
            >
              <div className="w-[23px] h-[23px] rounded-full bg-subtle ring-1 ring-border flex items-center justify-center">
                <User className="w-[14px] h-[14px] text-muted" />
              </div>
              <span className="text-[11px] leading-none font-medium">Sign in</span>
            </button>
          )}
        </div>
      </div>
    </nav>
  );
}

type SocialTwoFactor = NonNullable<SocialSignInResult["twoFactor"]>;

function SignInModal({ onClose, onSwitch, onShowOnboard, context, initialSocialTwoFactor }: { onClose: () => void; onSwitch: () => void; onShowOnboard?: () => void; context?: InteractionContext; initialSocialTwoFactor?: SocialTwoFactor }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | "apple" | null>(null);
  const [view, setView] = useState<"form" | "forgot" | "forgot-sent" | "2fa">(initialSocialTwoFactor ? "2fa" : "form");
  // Set while a Google / Apple sign-in is waiting for its emailed code
  const [socialTwoFactor, setSocialTwoFactor] = useState<SocialTwoFactor | null>(initialSocialTwoFactor ?? null);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorError, setTwoFactorError] = useState("");
  const [resendingCode, setResendingCode] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const { isMobile } = useContext(MobileContext);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const { update } = useSession();

  useEffect(() => {
    if (!isNative) return;

    // Using simple window height detection for better compatibility or Capacitor listeners if available
    const handleResize = () => {
      // In Capacitor, the window height changes when the keyboard opens
      const isKeyboard = window.innerHeight < window.screen.height * 0.7;
      setIsKeyboardOpen(isKeyboard);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Shared by the password step and the 2FA step — both end in the same NextAuth call.
  const completeSignIn = async (loginData: any, code?: string) => {
    const result = await nextAuthSignIn("credentials", {
      redirect: false,
      email,
      password,
      ...(code ? { twoFactorCode: code } : {}),
    });

    // A refused sign-in still comes back with ok: true, so check error too
    if (result?.ok && !result.error) {
      await update(); // Force session update so UI reflects signed-in state immediately

      // /api/auth/login returns the user as `id`, not `userId`.
      const userId = loginData.id;
      const fromEmailVerification = sessionStorage.getItem('fromEmailVerification');

      if (userId) {
        if (fromEmailVerification === 'true') {
          // Always show onboarding after email verification
          sessionStorage.removeItem('fromEmailVerification');
          onShowOnboard?.();
        } else {
          // Otherwise show onboarding only if the user has no interests yet
          fetch(`/api/interests?userId=${userId}`)
            .then(res => res.json())
            .then(d => {
              const interests = Array.isArray(d) ? d : d?.interests;
              if (!interests || interests.length === 0) {
                onShowOnboard?.();
              }
            })
            .catch(() => { });
        }
      }
      onClose();
    } else {
      setError("Sign in failed — try again");
    }
  };

  const handleSocialResult = async (r: SocialSignInResult) => {
    if (r.twoFactor) {
      setSocialTwoFactor(r.twoFactor);
      setTwoFactorCode("");
      setTwoFactorError("");
      setResendMessage("");
      setView("2fa");
    } else if (r.ok) {
      await update();
      onClose();
      if (r.showOnboard) onShowOnboard?.();
    } else if (r.error) {
      setError(r.error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setEmailError("");
    setPasswordError("");

    let hasError = false;

    if (!email.trim()) {
      setEmailError("Email is required");
      hasError = true;
    }

    if (!password.trim()) {
      setPasswordError("Password is required");
      hasError = true;
    } else if (password.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      hasError = true;
    }

    if (hasError) return;
    setLoading(true);
    try {
      // Login or auto-create user
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        if (data.requiresVerification) {
          setError(`Your account is not verified. Please check your email (${data.email}) and verify your account to sign in.`);
        } else {
          setError(data.error || "Something went wrong");
        }
        return;
      }

      if (data.requires2FA) {
        setTwoFactorError("");
        setTwoFactorCode("");
        setView("2fa");
        return;
      }

      await completeSignIn(data);
    } catch {
      setError("Connection error — try again");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!twoFactorCode.trim()) { setTwoFactorError("Enter the code we emailed you"); return; }
    setTwoFactorError("");
    setLoading(true);
    try {
      if (socialTwoFactor) {
        const r = await finishFirebaseSignIn(socialTwoFactor.idToken, "/", twoFactorCode);
        if (r.ok) await handleSocialResult(r);
        else setTwoFactorError(r.error || "Invalid or expired code");
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, twoFactorCode }),
      });
      const data = await res.json();

      if (!res.ok) {
        setTwoFactorError(data.error || "Invalid or expired code");
        return;
      }

      await completeSignIn(data, twoFactorCode);
    } catch {
      setTwoFactorError("Connection error — try again");
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    setResendingCode(true);
    setResendMessage("");
    try {
      if (socialTwoFactor) {
        // Signing in again without a code sends a new one
        const r = await finishFirebaseSignIn(socialTwoFactor.idToken);
        if (r.twoFactor) setResendMessage("A new code has been sent.");
        else if (r.ok) await handleSocialResult(r);
        else setResendMessage(r.error || "Couldn't resend — try again.");
        return;
      }
      await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      setResendMessage("A new code has been sent.");
    } catch {
      setResendMessage("Couldn't resend — try again.");
    } finally {
      setResendingCode(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotLoading(true);
    try {
      await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: forgotEmail || email }),
      });
      setView("forgot-sent");
    } catch {
      // still show sent screen
      setView("forgot-sent");
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center md:items-center md:justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div
        className={`relative bg-background w-full md:max-w-md md:mx-4 overflow-hidden flex flex-col max-h-[95dvh] md:max-h-[90dvh] ${isMobile
          ? "rounded-t-3xl animate-slide-up"
          : "rounded-2xl shadow-2xl animate-scale-in"
          }`}
      >

        {view === "form" && (
          <div className="overflow-y-auto">
            <div className={`px-8 pt-8 pb-6 transition-all duration-300 ${isNative && isKeyboardOpen ? 'pt-4' : 'pt-8'}`}>
              {!(isNative && isKeyboardOpen) && (
                <div className="flex justify-center mb-6 animate-in fade-in zoom-in duration-300">
                  <AlbizLogo size={48} />
                </div>
              )}
              <h2 className="text-xl font-bold text-center text-foreground mb-1">Welcome back</h2>
              <p className="text-sm text-muted text-center mb-6">{getAuthSubtitle("signin", context)}</p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted-strong block mb-1.5">Email</label>
                  <input type="email" value={email} onChange={e => { setEmail(e.target.value); setError(""); setEmailError(""); }} placeholder="you@example.com" className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all" autoFocus />
                  {emailError && <p className="text-xs text-accent mt-1">{emailError}</p>}
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-muted-strong">Password</label>
                    <button type="button" onClick={() => { setForgotEmail(email); setView("forgot"); }} className="text-xs text-muted hover:text-accent transition-colors cursor-pointer">Forgot password?</button>
                  </div>
                  <div className="relative">
                    <input type={showPassword ? "text" : "password"} value={password} onChange={e => { setPassword(e.target.value); setError(""); setPasswordError(""); }} placeholder="Enter your password" className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all pr-10" />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-muted-strong">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  {passwordError && <p className="text-xs text-accent mt-1">{passwordError}</p>}
                </div>
                {error && <p className="text-xs text-accent text-center mt-2">{error}</p>}
                <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Sign in
                </button>
              </form>
              <div className="flex items-center my-4">
                <div className="flex-1 h-px bg-border"></div>
                <span className="px-3 text-xs text-muted font-medium">OR</span>
                <div className="flex-1 h-px bg-border"></div>
              </div>
              <button type="button" disabled={socialLoading !== null} onClick={async () => { setSocialLoading("google"); const r = await signInWithGoogle("/"); await handleSocialResult(r); setSocialLoading(null); }} className="w-full py-2.5 rounded-xl border border-border bg-background text-foreground font-semibold hover:bg-surface-raised hover:border-border-strong hover:shadow-sm active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50">
                {socialLoading === "google" ? <Loader2 className="w-5 h-5 animate-spin text-muted" /> : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                )}
                Continue with Google
              </button>
              <button type="button" disabled={socialLoading !== null} onClick={async () => { setSocialLoading("apple"); const r = await signInWithApple("/"); await handleSocialResult(r); setSocialLoading(null); }} className="w-full mt-3 py-2.5 rounded-xl bg-foreground text-white font-semibold hover:bg-[#1a1a1a] hover:shadow-sm active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50">
                {socialLoading === "apple" ? <Loader2 className="w-5 h-5 animate-spin text-muted" /> : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.05 12.04c-.03-2.6 2.13-3.85 2.23-3.91-1.22-1.78-3.11-2.02-3.78-2.05-1.61-.16-3.14.95-3.96.95-.81 0-2.07-.93-3.4-.9-1.75.03-3.36 1.02-4.26 2.58-1.81 3.15-.46 7.81 1.3 10.37.86 1.25 1.89 2.66 3.23 2.61 1.29-.05 1.78-.84 3.34-.84 1.56 0 2 .84 3.37.81 1.39-.02 2.27-1.28 3.12-2.54.98-1.46 1.39-2.87 1.41-2.95-.03-.01-2.71-1.04-2.74-4.13zM14.6 4.39c.71-.87 1.2-2.07 1.06-3.27-1.03.04-2.27.69-3.01 1.55-.66.76-1.24 1.98-1.08 3.15 1.15.09 2.32-.58 3.03-1.43z" />
                  </svg>
                )}
                Continue with Apple
              </button>
            </div>
            <div className="px-8 pt-5 pb-8 bg-surface-raised border-t border-subtle text-center">
              <span className="text-sm text-muted">Don&apos;t have an account? </span>
              <button onClick={onSwitch} className="text-sm text-accent font-semibold hover:text-accent-hover cursor-pointer transition-colors">Sign up</button>
            </div>
          </div>
        )}

        {view === "forgot" && (
          <div className="px-8 pt-8 pb-12" style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom, 0px))' }}>
            <button type="button" onClick={() => setView("form")} className="flex items-center gap-1.5 text-xs text-muted hover:text-foreground mb-6 transition-colors cursor-pointer">
              <ChevronLeft className="w-3.5 h-3.5" /> Back
            </button>
            {!(isNative && isKeyboardOpen) && (
              <div className="flex justify-center mb-6 animate-in fade-in zoom-in duration-300">
                <AlbizLogo size={40} />
              </div>
            )}
            <h2 className="text-xl font-bold text-center text-foreground mb-1">Forgot your password?</h2>
            <p className="text-sm text-muted text-center mb-6">Enter your email and we&apos;ll send you a reset link.</p>
            <form onSubmit={handleForgot} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-strong block mb-1.5">Email</label>
                <input type="email" value={forgotEmail} onChange={e => setForgotEmail(e.target.value)} placeholder="you@example.com" className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all" autoFocus />
              </div>
              <button type="submit" disabled={forgotLoading || !forgotEmail.trim()} className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
                {forgotLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Send reset link
              </button>
            </form>
          </div>
        )}

        {view === "forgot-sent" && (
          <div className="px-8 pt-8 pb-12 text-center" style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom, 0px))' }}>
            {!(isNative && isKeyboardOpen) && (
              <div className="flex justify-center mb-6 animate-in fade-in zoom-in duration-300">
                <AlbizLogo size={40} />
              </div>
            )}
            <h2 className="text-xl font-bold text-foreground mb-2">Check your email</h2>
            <p className="text-sm text-muted mb-6">If an account exists for <span className="text-foreground font-medium">{forgotEmail || email}</span>, you&apos;ll receive a password reset link shortly.</p>
            <button onClick={onClose} className="w-full py-2.5 rounded-xl bg-foreground text-white font-medium hover:bg-body transition-colors cursor-pointer">Done</button>
          </div>
        )}

        {view === "2fa" && (
          <div className="px-8 pt-8 pb-12" style={{ paddingBottom: 'calc(2.5rem + env(safe-area-inset-bottom, 0px))' }}>
            <button type="button" onClick={() => { setSocialTwoFactor(null); setView("form"); }} className="flex items-center gap-1.5 text-xs text-muted hover:text-foreground mb-6 transition-colors cursor-pointer">
              <ChevronLeft className="w-3.5 h-3.5" /> Back
            </button>
            {!(isNative && isKeyboardOpen) && (
              <div className="flex justify-center mb-6 animate-in fade-in zoom-in duration-300">
                <AlbizLogo size={40} />
              </div>
            )}
            <h2 className="text-xl font-bold text-center text-foreground mb-1">Enter verification code</h2>
            <p className="text-sm text-muted text-center mb-6">We sent a 6-digit code to <span className="text-foreground font-medium">{socialTwoFactor?.email ?? email}</span>.</p>
            <form onSubmit={handleVerifyCode} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-muted-strong block mb-1.5">Code</label>
                <input type="text" inputMode="numeric" maxLength={6} value={twoFactorCode} onChange={e => { setTwoFactorCode(e.target.value.replace(/\D/g, "")); setTwoFactorError(""); }} placeholder="123456" className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm tracking-[0.3em] text-center outline-none focus:ring-2 focus:ring-accent/20 transition-all" autoFocus />
                {twoFactorError && <p className="text-xs text-accent mt-1">{twoFactorError}</p>}
              </div>
              <button type="submit" disabled={loading} className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2">
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                Verify
              </button>
              <div className="text-center">
                <button type="button" onClick={handleResendCode} disabled={resendingCode} className="text-xs text-muted hover:text-accent transition-colors cursor-pointer disabled:opacity-50">
                  {resendingCode ? "Sending..." : "Resend code"}
                </button>
                {resendMessage && <p className="text-xs text-muted mt-1">{resendMessage}</p>}
              </div>
            </form>
          </div>
        )}

        {!(isNative && isKeyboardOpen) && (
          <button
            onClick={onClose}
            className={`absolute z-10 right-4 p-1.5 hover:bg-card rounded-lg animate-in fade-in duration-300 top-4`}
          >
            <X className="w-5 h-5 text-muted" />
          </button>
        )}
      </div>

    </div>
  );
}

function SignUpModal({ onClose, onSwitch, onShowOnboard, context, onTwoFactor }: { onClose: () => void; onSwitch: () => void; onShowOnboard?: () => void; context?: InteractionContext; onTwoFactor: (twoFactor: SocialTwoFactor) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const { update } = useSession();
  const [loading, setLoading] = useState(false);
  const [socialLoading, setSocialLoading] = useState<"google" | "apple" | null>(null);
  const [view, setView] = useState<"form" | "sent">("form");
  const [resendLoading, setResendLoading] = useState(false);
  const [resendMessage, setResendMessage] = useState("");
  const { isMobile } = useContext(MobileContext);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);

  useEffect(() => {
    if (!isNative) return;
    const handleResize = () => {
      const isKeyboard = window.innerHeight < window.screen.height * 0.7;
      setIsKeyboardOpen(isKeyboard);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) { setError("All fields are required"); return; }
    const passwordProblem = checkPassword(password);
    if (passwordProblem) { setError(passwordProblem); return; }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email, password }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Something went wrong");
        return;
      }

      // Account created — show the persistent "check your email" screen.
      // Do NOT sign the user in here. They must verify via email first.
      setView("sent");
    } catch {
      setError("Connection error — try again");
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (resendLoading) return;
    setResendLoading(true);
    setResendMessage("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (res.ok) {
        setResendMessage("Verification email sent. Check your inbox.");
      } else {
        const data = await res.json().catch(() => ({}));
        setResendMessage(data.error || "Couldn't resend. Try again later.");
      }
    } catch {
      setResendMessage("Connection error — try again");
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-end justify-center md:items-center md:justify-center">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className={`relative bg-background w-full md:max-w-md md:mx-4 overflow-hidden flex flex-col max-h-[95dvh] md:max-h-[90dvh] ${isMobile
        ? "rounded-t-3xl animate-slide-up"
        : "rounded-2xl shadow-2xl animate-scale-in"
        }`}>

        {view === "form" && (
          <div className="overflow-y-auto">
            <div className={`px-8 pt-8 pb-6 transition-all duration-300 ${isNative && isKeyboardOpen ? 'pt-4' : 'pt-8'}`}>
              {!(isNative && isKeyboardOpen) && (
                <div className="flex justify-center mb-6 animate-in fade-in zoom-in duration-300">
                  <AlbizLogo size={48} />
                </div>
              )}
              <h2 className="text-xl font-bold text-center text-foreground mb-1">Create your account</h2>
              <p className="text-sm text-muted text-center mb-6">{getAuthSubtitle("signup", context)}</p>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted-strong block mb-1.5">Full name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={e => { setName(e.target.value); setError(""); }}
                    placeholder="Your name"
                    className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                    autoFocus
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-strong block mb-1.5">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={e => { setEmail(e.target.value); setError(""); }}
                    placeholder="you@example.com"
                    className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-strong block mb-1.5">Password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={e => { setPassword(e.target.value); setError(""); }}
                      placeholder={PASSWORD_HINT}
                      className="w-full px-4 py-2.5 rounded-xl bg-card border border-border text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all pr-10"
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-muted-strong">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {error && <p className="text-xs text-accent text-center">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Create account
                </button>
              </form>
              <div className="flex items-center my-4">
                <div className="flex-1 h-px bg-border"></div>
                <span className="px-3 text-xs text-muted font-medium">OR</span>
                <div className="flex-1 h-px bg-border"></div>
              </div>
              <button
                type="button"
                disabled={socialLoading !== null}
                onClick={async () => { setSocialLoading("google"); const r = await signInWithGoogle("/"); if (r.twoFactor) onTwoFactor(r.twoFactor); else if (!r.ok && r.error) setError(r.error); else if (r.ok) { await update(); onClose(); if (r.showOnboard) onShowOnboard?.(); } setSocialLoading(null); }}
                className="w-full py-2.5 rounded-xl border border-border bg-background text-foreground font-semibold hover:bg-surface-raised hover:border-border-strong hover:shadow-sm active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50"
              >
                {socialLoading === "google" ? <Loader2 className="w-5 h-5 animate-spin text-muted" /> : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                )}
                Continue with Google
              </button>
              <button type="button" disabled={socialLoading !== null} onClick={async () => { setSocialLoading("apple"); const r = await signInWithApple("/"); if (r.twoFactor) onTwoFactor(r.twoFactor); else if (!r.ok && r.error) setError(r.error); else if (r.ok) { await update(); onClose(); if (r.showOnboard) onShowOnboard?.(); } setSocialLoading(null); }} className="w-full mt-3 py-2.5 rounded-xl bg-foreground text-white font-semibold hover:bg-[#1a1a1a] hover:shadow-sm active:scale-[0.98] transition-all cursor-pointer flex items-center justify-center gap-2.5 disabled:opacity-50">
                {socialLoading === "apple" ? <Loader2 className="w-5 h-5 animate-spin text-muted" /> : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.05 12.04c-.03-2.6 2.13-3.85 2.23-3.91-1.22-1.78-3.11-2.02-3.78-2.05-1.61-.16-3.14.95-3.96.95-.81 0-2.07-.93-3.4-.9-1.75.03-3.36 1.02-4.26 2.58-1.81 3.15-.46 7.81 1.3 10.37.86 1.25 1.89 2.66 3.23 2.61 1.29-.05 1.78-.84 3.34-.84 1.56 0 2 .84 3.37.81 1.39-.02 2.27-1.28 3.12-2.54.98-1.46 1.39-2.87 1.41-2.95-.03-.01-2.71-1.04-2.74-4.13zM14.6 4.39c.71-.87 1.2-2.07 1.06-3.27-1.03.04-2.27.69-3.01 1.55-.66.76-1.24 1.98-1.08 3.15 1.15.09 2.32-.58 3.03-1.43z" />
                  </svg>
                )}
                Continue with Apple
              </button>
            </div>
            <div className="px-8 pt-5 pb-8 bg-surface-raised border-t border-subtle text-center">
              <span className="text-sm text-muted">Already have an account? </span>
              <button onClick={onSwitch} className="text-sm text-accent font-semibold hover:text-accent-hover cursor-pointer transition-colors">Sign in</button>
            </div>
          </div>
        )}

        {view === "sent" && (
          <div className="px-8 pt-8 pb-8 text-center">
            <div className="flex justify-center mb-6"><AlbizLogo size={40} /></div>
            <h2 className="text-xl font-bold text-foreground mb-2">Check your email</h2>
            <p className="text-sm text-muted mb-6">
              We sent a verification link to <span className="text-foreground font-medium">{email}</span>. Click the link in the email to activate your account before signing in.
            </p>
            <button
              onClick={handleResend}
              disabled={resendLoading}
              className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 mb-2"
            >
              {resendLoading && <Loader2 className="w-4 h-4 animate-spin" />}
              {resendLoading ? "Sending…" : "Resend verification email"}
            </button>
            <button
              onClick={onSwitch}
              className="w-full py-2.5 rounded-xl bg-surface-raised border border-border text-foreground font-medium hover:bg-card transition-colors cursor-pointer"
            >
              Back to sign in
            </button>
            {resendMessage && (
              <p className="text-xs text-muted mt-3">{resendMessage}</p>
            )}
            <p className="text-xs text-muted mt-4">
              The link expires in 24 hours. Check your spam folder if you don&apos;t see it.
            </p>
          </div>
        )}

        {!(isNative && isKeyboardOpen) && (
          <button
            onClick={onClose}
            className={`absolute z-10 right-4 p-1.5 hover:bg-card rounded-lg animate-in fade-in duration-300 top-4`}
          >
            <X className="w-5 h-5 text-muted" />
          </button>
        )}
      </div>
    </div>
  );
}

function StoryCreator({ onClose, onPublish }: { onClose: () => void; onPublish: () => void }) {
  const { currentUserId, userProfile } = useContext(AuthContext);
  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = ""; }; }, []);
  const [visibility, setVisibility] = useState<"public" | "circle">("public");
  const [textOverlay, setTextOverlay] = useState("");
  const [textStyle, setTextStyle] = useState({ bold: false, italic: false, align: "center" as "left" | "center" | "right" });
  const [textColor, setTextColor] = useState("#ffffff");
  const [uploadedMedia, setUploadedMedia] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const [storyLocation, setStoryLocation] = useState("");
  // Image position/scale within the frame
  const [imgPos, setImgPos] = useState({ x: 0, y: 0, scale: 1 });
  const [imgFit, setImgFit] = useState<"contain" | "cover">("contain");
  const imgDragRef = useRef<{ startX: number; startY: number; startPosX: number; startPosY: number } | null>(null);
  const storyFileRef = useRef<HTMLInputElement>(null);
  const [activeStickers, setActiveStickers] = useState<string[]>([]);
  const [elementPositions, setElementPositions] = useState<Record<string, { x: number; y: number; scale: number; rotation: number; opacity: number; zIndex: number; blur?: number }>>({
    text: { x: 50, y: 85, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    poll: { x: 50, y: 30, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    question: { x: 50, y: 30, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    location: { x: 20, y: 75, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    hashtag: { x: 80, y: 70, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    time: { x: 85, y: 8, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    mention: { x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    link: { x: 50, y: 60, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
    music: { x: 15, y: 90, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
  });
  // Real content for each sticker type — separate from position/transform state.
  const [stickerContent, setStickerContent] = useState<Record<string, any>>({
    poll: { question: "", options: ["", ""] },
    question: { prompt: "" },
    mention: { userId: null, handle: "", name: "", avatar: null },
    hashtag: { tag: "" },
    link: { url: "" },
    music: { title: "", artist: "" },
  });
  const updateStickerContent = (id: string, patch: Record<string, any>) => {
    setStickerContent(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  };
  const [showMentionPicker, setShowMentionPicker] = useState(false);
  const [showHashtagPicker, setShowHashtagPicker] = useState(false);
  const [showMusicPicker, setShowMusicPicker] = useState(false);
  const [textBackgroundColor, setTextBackgroundColor] = useState<string | null>(null);
  const [locationGeo, setLocationGeo] = useState<{ lat: number; lng: number; placeId: string } | null>(null);
  // True while a sticker gesture (drag or pinch) is actively in progress —
  // lets the separate background-image pan system (handleImgDragMove) know
  // to stay out of the way, without needing a rendered "which element" id.
  const stickerGestureActive = useRef(false);
  const [selectedElement, setSelectedElement] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [draftSaved, setDraftSaved] = useState(false);

  const lastToggle = useRef<{ id: string; ts: number }>({ id: "", ts: 0 });
  const toggleSticker = (sticker: string) => {
    const now = Date.now();
    if (lastToggle.current.id === sticker && now - lastToggle.current.ts < 300) return;
    lastToggle.current = { id: sticker, ts: now };
    setActiveStickers(prev => prev.includes(sticker) ? prev.filter(s => s !== sticker) : [...prev, sticker]);
  };

  // Instagram-style transform gestures — one finger drags to reposition, two
  // fingers pinch to resize and rotate simultaneously (mouse users get drag
  // only, same as Story creation on a real Instagram desktop web client,
  // which has no rotate affordance either). `filterTaps: true` means a tap
  // never reaches onDrag at all — the wrapper's own onClick handles
  // tap-to-select, so a still-finger tap can never be misread as a
  // near-zero-distance drag/rotation.
  const bindGesture = useGesture(
    {
      onDrag: ({ args: [id], first, last, movement: [mx, my], memo, event }) => {
        if (first) { event.stopPropagation(); setSelectedElement(id); }
        const canvas = (event.target as HTMLElement | null)?.closest<HTMLElement>("[data-story-canvas]");
        const state = first
          ? { rect: canvas?.getBoundingClientRect() ?? null, base: elementPositions[id] ?? { x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, zIndex: 20 } }
          : memo;
        if (last) stickerGestureActive.current = false;
        else stickerGestureActive.current = true;
        if (!state?.rect) return state;
        const x = Math.max(5, Math.min(95, state.base.x + (mx / state.rect.width) * 100));
        const y = Math.max(5, Math.min(95, state.base.y + (my / state.rect.height) * 100));
        setElementPositions(prev => ({ ...prev, [id]: { ...prev[id], x, y } }));
        return state;
      },
      onPinch: ({ args: [id], first, last, da: [d, a], memo }) => {
        if (first) setSelectedElement(id);
        stickerGestureActive.current = !last;
        const state = first
          ? { d0: d, a0: a, scale: elementPositions[id]?.scale ?? 1, rotation: elementPositions[id]?.rotation ?? 0 }
          : memo;
        const scale = Math.max(0.5, Math.min(2, state.scale * (d / state.d0)));
        const rotation = state.rotation + (a - state.a0);
        setElementPositions(prev => ({ ...prev, [id]: { ...prev[id], scale, rotation } }));
        return state;
      },
    },
    { drag: { filterTaps: true }, pinch: { rubberband: true } }
  );
  const setElementOpacity = (elementId: string, val: number) => {
    setElementPositions(prev => ({ ...prev, [elementId]: { ...prev[elementId], opacity: val } }));
  };
  const setElementBlur = (elementId: string, val: number) => {
    setElementPositions(prev => ({ ...prev, [elementId]: { ...prev[elementId], blur: val } }));
  };
  const reorderElement = (elementId: string, dir: "front" | "back") => {
    setElementPositions(prev => {
      const zs = Object.values(prev).map(p => p.zIndex ?? 20);
      const z = dir === "front" ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
      return { ...prev, [elementId]: { ...prev[elementId], zIndex: z } };
    });
  };

  const textColors = ["#ffffff", "#0a0a0a", "#F44444", "#FFD700", "#00D4FF", "#9B59B6"];
  const stickers = [
    { id: "poll", label: "Poll", icon: BarChart3 }, { id: "question", label: "Question", icon: MessageCircle },
    { id: "mention", label: "Mention", icon: AtSign }, { id: "hashtag", label: "Hashtag", icon: Hash },
    { id: "link", label: "Link", icon: Link2 },
    { id: "time", label: "Time", icon: Clock }, { id: "music", label: "Music", icon: Activity },
  ];

  // Real file upload to Azure blob storage
  const handleStoryFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    setUploadError(null);
    try {
      for (const file of Array.from(files)) {
        const result = await api.uploadFile(file, currentUserId, "stories");
        setUploadedMedia(prev => [...prev, result.url]);
      }
    } catch (err) {
      console.error("Story upload failed:", err);
      setUploadError("Upload failed. Please try again.");
      setTimeout(() => setUploadError(null), 4000);
    } finally {
      setUploading(false);
      if (storyFileRef.current) storyFileRef.current.value = "";
    }
  };

  // Draft management
  const [savingDraft, setSavingDraft] = useState(false);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [showDrafts, setShowDrafts] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);

  // Load drafts on mount
  const refreshDrafts = () => {
    api.getStories(currentUserId, "draft").then((data: any) => {
      const all = (data.storyUsers || []).flatMap((su: any) => su.stories);
      setDrafts(all);
    }).catch(() => { });
  };
  useEffect(() => { refreshDrafts(); }, [currentUserId]);

  // Load a draft into the editor
  const handleEditDraft = (draft: any) => {
    setEditingDraftId(draft.id);
    setUploadedMedia([draft.imageUrl]);
    setTextOverlay(draft.textOverlay || "");
    setTextColor(draft.textColor || "#ffffff");
    setTextStyle({
      bold: draft.textBold ?? false,
      italic: draft.textItalic ?? false,
      align: (draft.textAlign ?? "center") as "left" | "center" | "right",
    });
    setTextBackgroundColor(draft.textBackgroundColor ?? null);
    setStoryLocation(draft.location || "");
    setLocationGeo(
      draft.locationLat != null && draft.locationLng != null
        ? { lat: draft.locationLat, lng: draft.locationLng, placeId: draft.locationPlaceId ?? "" }
        : null
    );
    setImgPos({ x: draft.imgPosX ?? 0, y: draft.imgPosY ?? 0, scale: draft.imgScale ?? 1 });
    setImgFit(draft.imgFit || "contain");
    setVisibility(draft.visibility === "circle" ? "circle" : "public");

    // Restore element positions + real content from the normalized sticker
    // array — handles both the current shape and an older, pre-upgrade draft.
    const elements = normalizeStoryStickers(draft.stickers);
    setActiveStickers(elements.map((el) => el.id));
    setElementPositions((prev) => ({
      ...prev,
      text: { x: draft.textPosX ?? 50, y: draft.textPosY ?? 50, scale: draft.textScale ?? 1, rotation: draft.textRotation ?? 0, opacity: draft.textOpacity ?? 1, zIndex: 20 },
      location: { x: draft.locPosX ?? 50, y: draft.locPosY ?? 20, scale: 1, rotation: 0, opacity: 1, zIndex: 20 },
      ...elements.reduce((acc, el) => ({ ...acc, [el.id]: { x: el.x, y: el.y, scale: el.scale, rotation: el.rotation, opacity: el.opacity, zIndex: el.zIndex } }), {} as Record<string, any>),
    }));
    setStickerContent((prev) => ({
      ...prev,
      ...elements.reduce((acc, el) => {
        if (el.type === "poll") return { ...acc, poll: { question: el.data.question ?? "", options: el.data.options ?? ["", ""] } };
        if (el.type === "question") return { ...acc, question: { prompt: el.data.prompt ?? "" } };
        if (el.type === "mention") return { ...acc, mention: { userId: el.data.userId ?? null, handle: el.data.handle ?? "", name: el.data.name ?? "", avatar: el.data.avatar ?? null } };
        if (el.type === "hashtag") return { ...acc, hashtag: { tag: el.data.tag ?? "" } };
        if (el.type === "link") return { ...acc, link: { url: el.data.url ?? "" } };
        if (el.type === "music") return { ...acc, music: { title: el.data.title ?? "", artist: el.data.artist ?? "" } };
        return acc;
      }, {} as Record<string, any>),
    }));
    setShowDrafts(false);
  };

  // Save as new draft or update existing draft
  // Shared by save-draft and publish — one array element per active sticker,
  // real content included. Stickers with no real content yet (e.g. a poll
  // toggled on but never given a question) are dropped rather than sent, so
  // an incomplete sticker can't fail the whole post.
  const buildStickerData = () => {
    if (activeStickers.length === 0) return undefined;
    return activeStickers
      .map((id) => {
        const pos = elementPositions[id] ?? { x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, zIndex: 20 };
        let data: Record<string, any> = {};
        if (id === "poll") data = { question: stickerContent.poll.question.trim(), options: stickerContent.poll.options.map((o: string) => o.trim()).filter(Boolean) };
        else if (id === "question") data = { prompt: stickerContent.question.prompt.trim() };
        else if (id === "mention") data = stickerContent.mention.userId ? { ...stickerContent.mention } : {};
        else if (id === "hashtag") data = { tag: stickerContent.hashtag.tag.trim() };
        else if (id === "link") data = { url: stickerContent.link.url.trim() };
        else if (id === "music") data = { ...stickerContent.music, title: stickerContent.music.title.trim(), artist: stickerContent.music.artist.trim() };
        return { id, type: id, x: pos.x, y: pos.y, scale: pos.scale, rotation: pos.rotation, opacity: pos.opacity, zIndex: pos.zIndex, blur: pos.blur ?? 0, data };
      })
      .filter((el) => {
        if (el.type === "poll") return !!el.data.question && el.data.options.length >= 2;
        if (el.type === "question") return !!el.data.prompt;
        if (el.type === "mention") return !!el.data.userId;
        if (el.type === "hashtag") return !!el.data.tag;
        if (el.type === "link") return !!el.data.url;
        if (el.type === "music") return !!el.data.title;
        return true; // time
      });
  };

  const handleSaveDraft = async () => {
    if (!uploadedMedia.length || savingDraft) return;
    setSavingDraft(true);
    const stickerData = buildStickerData();
    try {
      if (editingDraftId) {
        await api.deleteStory(editingDraftId, currentUserId);
      }
      for (const imageUrl of uploadedMedia) {
        await api.createStory(currentUserId, imageUrl, {
          textOverlay: textOverlay || undefined,
          textColor: textColor || undefined,
          textBold: textStyle.bold,
          textItalic: textStyle.italic,
          textAlign: textStyle.align,
          textPosX: elementPositions.text?.x ?? 50,
          textPosY: elementPositions.text?.y ?? 50,
          textScale: elementPositions.text?.scale ?? 1,
          textRotation: elementPositions.text?.rotation ?? 0,
          textOpacity: elementPositions.text?.opacity ?? 1,
          textBackgroundColor: textBackgroundColor ?? undefined,
          location: storyLocation || undefined,
          locationLat: locationGeo?.lat,
          locationLng: locationGeo?.lng,
          locationPlaceId: locationGeo?.placeId,
          locPosX: elementPositions.location?.x ?? 50,
          locPosY: elementPositions.location?.y ?? 20,
          imgPosX: imgPos.x,
          imgPosY: imgPos.y,
          imgScale: imgPos.scale,
          imgFit,
          stickers: stickerData,
          visibility,
          status: "draft",
        });
      }
      if (isNative) {
        showToast("Draft saved");
        onClose();
      } else {
        setEditingDraftId(null);
        setDraftSaved(true);
        refreshDrafts();
        setTimeout(() => setDraftSaved(false), 2000);
      }
    } catch { }
    setSavingDraft(false);
  };

  // Delete a draft
  const handleDeleteDraft = async (draftId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    await api.deleteStory(draftId, currentUserId).catch(() => { });
    setDrafts(prev => prev.filter(d => d.id !== draftId));
    if (editingDraftId === draftId) setEditingDraftId(null);
  };

  const handlePostStory = async () => {
    if (!uploadedMedia.length || posting) return;
    setPosting(true);
    setPostError(null);
    const stickerData = buildStickerData();
    try {
      if (editingDraftId) {
        await api.deleteStory(editingDraftId, currentUserId).catch(() => { });
      }
      for (const imageUrl of uploadedMedia) {
        await api.createStory(currentUserId, imageUrl, {
          textOverlay: textOverlay || undefined,
          textColor: textColor || undefined,
          textBold: textStyle.bold,
          textItalic: textStyle.italic,
          textAlign: textStyle.align,
          textPosX: elementPositions.text?.x ?? 50,
          textPosY: elementPositions.text?.y ?? 50,
          textScale: elementPositions.text?.scale ?? 1,
          textRotation: elementPositions.text?.rotation ?? 0,
          textOpacity: elementPositions.text?.opacity ?? 1,
          textBackgroundColor: textBackgroundColor ?? undefined,
          location: storyLocation || undefined,
          locationLat: locationGeo?.lat,
          locationLng: locationGeo?.lng,
          locationPlaceId: locationGeo?.placeId,
          locPosX: elementPositions.location?.x ?? 50,
          locPosY: elementPositions.location?.y ?? 20,
          imgPosX: imgPos.x,
          imgPosY: imgPos.y,
          imgScale: imgPos.scale,
          imgFit,
          stickers: stickerData,
          visibility,
        });
      }
      onPublish();
      onClose();
    } catch (err) {
      console.error("Story post failed:", err);
      setPostError("Failed to post. Please try again.");
    } finally {
      setPosting(false);
    }
  };

  // Image drag within frame (for repositioning)
  const handleImgDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    imgDragRef.current = { startX: clientX, startY: clientY, startPosX: imgPos.x, startPosY: imgPos.y };
  };
  const handleImgDragMove = (e: React.MouseEvent | React.TouchEvent) => {
    const ref = imgDragRef.current;
    if (!ref || stickerGestureActive.current) return;
    const clientX = "touches" in e ? e.touches[0].clientX : e.clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : e.clientY;
    const newX = ref.startPosX + (clientX - ref.startX);
    const newY = ref.startPosY + (clientY - ref.startY);
    setImgPos(prev => ({ ...prev, x: newX, y: newY }));
  };
  const handleImgDragEnd = () => { imgDragRef.current = null; };
  const handleImgWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    setImgPos(prev => ({ ...prev, scale: Math.max(0.5, Math.min(3, prev.scale + (e.deltaY > 0 ? -0.05 : 0.05))) }));
  };

  // Real place search (Google Places, server-proxied) — replaces the old
  // hardcoded city-pill list. `placeSessionToken` groups one search session
  // per Places' own billing/session model.
  const [placeSuggestions, setPlaceSuggestions] = useState<{ placeId: string; description: string; mainText: string; secondaryText: string }[]>([]);
  const [placeSearchLoading, setPlaceSearchLoading] = useState(false);
  // "not-configured" (server has no Google Places API key) is a distinct,
  // clearly-labeled state from "failed" (a transient request/network error)
  // — collapsing both into one generic message would hide a real
  // configuration gap behind "temporarily unavailable".
  const [placeSearchStatus, setPlaceSearchStatus] = useState<"idle" | "ok" | "not-configured" | "failed">("idle");
  const placeSessionToken = useRef(Math.random().toString(36).slice(2));
  const placeDebounceRef = useRef<NodeJS.Timeout | null>(null);
  // Guards against a slower, older request's response overwriting a newer
  // one's — the debounce only delays firing, it doesn't stop two requests
  // from being in flight at once once the user keeps typing past it.
  const placeSearchGeneration = useRef(0);

  const runPlaceSearch = useCallback((query: string) => {
    const generation = ++placeSearchGeneration.current;
    setPlaceSearchLoading(true);
    api.searchPlaces(query, placeSessionToken.current)
      .then((res) => {
        if (placeSearchGeneration.current !== generation) return;
        setPlaceSuggestions(res.suggestions ?? []);
        setPlaceSearchStatus(res.notConfigured ? "not-configured" : res.error ? "failed" : "ok");
      })
      .catch(() => {
        if (placeSearchGeneration.current !== generation) return;
        setPlaceSuggestions([]);
        setPlaceSearchStatus("failed");
      })
      .finally(() => {
        if (placeSearchGeneration.current === generation) setPlaceSearchLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!storyLocation.trim()) {
      placeSearchGeneration.current++;
      setPlaceSuggestions([]);
      setPlaceSearchStatus("idle");
      return;
    }
    if (placeDebounceRef.current) clearTimeout(placeDebounceRef.current);
    const query = storyLocation.trim();
    placeDebounceRef.current = setTimeout(() => runPlaceSearch(query), 300);
    return () => { if (placeDebounceRef.current) clearTimeout(placeDebounceRef.current); };
  }, [storyLocation, runPlaceSearch]);

  const retryPlaceSearch = () => {
    if (storyLocation.trim()) runPlaceSearch(storyLocation.trim());
  };

  const selectPlace = (suggestion: { placeId: string; description: string }) => {
    setStoryLocation(suggestion.description);
    setPlaceSuggestions([]);
    api.getPlaceDetails(suggestion.placeId)
      .then((details) => {
        if (details.lat != null && details.lng != null) {
          setLocationGeo({ lat: details.lat, lng: details.lng, placeId: suggestion.placeId });
        }
        // Google's Places session-token model expects a fresh token per
        // completed search+details session, not reuse across sessions.
        placeSessionToken.current = Math.random().toString(36).slice(2);
      })
      .catch(() => {});
  };

  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = "unset"; }; }, []);

  const stickerEl = (id: string, content: React.ReactNode, className: string, forceShow = false) => {
    if (!forceShow && !activeStickers.includes(id)) return null;
    const pos = elementPositions[id] ?? { x: 50, y: 50, scale: 1, rotation: 0, opacity: 1, zIndex: 20 };
    const isSelected = selectedElement === id;
    const showTransform = id !== "location";
    const blurVal = pos.blur ?? 0;
    return (
      <div
        className={`absolute touch-none cursor-move ${isSelected ? "ring-[1.5px] ring-white/80 shadow-2xl" : ""} ${className}`}
        style={{
          left: `${pos.x}%`, top: `${pos.y}%`,
          transform: `translate(-50%, -50%) rotate(${pos.rotation}deg) scale(${isSelected ? pos.scale * 1.04 : pos.scale})`,
          opacity: pos.opacity, zIndex: 20 + pos.zIndex,
          filter: blurVal > 0 ? `blur(${blurVal}px)` : undefined,
          willChange: "transform",
        }}
        {...bindGesture(id)}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); setSelectedElement(id); }}
      >
        {content}
        {isSelected && (
          <StoryElementToolbar
            opacity={pos.opacity}
            blur={blurVal}
            showTransform={showTransform}
            onOpacityChange={(val) => setElementOpacity(id, val)}
            onBlurChange={(val) => setElementBlur(id, val)}
            onReorder={(dir) => reorderElement(id, dir)}
          />
        )}
      </div>
    );
  };

  // Real, tap-to-edit-in-place content for each sticker type — shared between
  // the mobile and desktop preview canvases so there's one editing UI, not two.
  const renderStickerBody = (id: string): React.ReactNode => {
    const isSelected = selectedElement === id;
    const stopDrag = (e: React.SyntheticEvent) => e.stopPropagation();
    switch (id) {
      case "poll": {
        const c = stickerContent.poll;
        if (!isSelected) {
          return (
            <div className="min-w-[180px]">
              <div className="bg-accent px-4 py-3">
                <p className="text-sm font-semibold text-white text-center">{c.question || "What do you think?"}</p>
              </div>
              <div className="bg-background px-3 pb-3 pt-2 space-y-1.5">
                {(c.options.length ? c.options : ["Option 1", "Option 2"]).map((o: string, i: number) => (
                  <div key={i} className="bg-card rounded-full px-3 py-2 text-sm text-center font-medium text-foreground">{o || `Option ${i + 1}`}</div>
                ))}
              </div>
            </div>
          );
        }
        return (
          <div className="min-w-[200px]" onMouseDown={stopDrag} onTouchStart={stopDrag} onClick={(e) => e.stopPropagation()}>
            <div className="bg-accent px-4 py-3">
              <input
                value={c.question}
                onChange={(e) => updateStickerContent("poll", { question: e.target.value })}
                placeholder="Ask a question..."
                autoFocus
                className="w-full text-sm font-semibold text-white text-center bg-transparent outline-none placeholder:text-white/50"
              />
            </div>
            <div className="bg-background px-3 pb-3 pt-2 space-y-1.5">
              {c.options.map((o: string, i: number) => (
                <div key={i} className="flex items-center gap-1">
                  <input
                    value={o}
                    onChange={(e) => updateStickerContent("poll", { options: c.options.map((x: string, j: number) => (j === i ? e.target.value : x)) })}
                    placeholder={`Option ${i + 1}`}
                    className="flex-1 bg-card rounded-full px-3 py-2 text-sm outline-none text-center font-medium text-foreground placeholder:text-muted"
                  />
                  {c.options.length > 2 && (
                    <button type="button" onClick={() => updateStickerContent("poll", { options: c.options.filter((_: string, j: number) => j !== i) })} className="text-muted hover:text-accent flex-shrink-0">
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
              {c.options.length < 4 && (
                <button type="button" onClick={() => updateStickerContent("poll", { options: [...c.options, ""] })} className="w-full rounded-full px-3 py-2 text-sm text-center text-muted border border-dashed border-border-strong font-medium">
                  Add another option...
                </button>
              )}
            </div>
          </div>
        );
      }
      case "question": {
        const c = stickerContent.question;
        if (!isSelected) {
          return (
            <div className="min-w-[180px]">
              <div className="bg-accent px-4 py-3">
                <p className="text-sm font-semibold text-white text-center">{c.prompt || "Ask me anything"}</p>
              </div>
              <div className="bg-background px-3 pb-3 pt-2">
                <div className="bg-card rounded-full px-3 py-2 text-sm text-muted text-center">Reply below...</div>
              </div>
            </div>
          );
        }
        return (
          <div className="min-w-[200px]" onMouseDown={stopDrag} onTouchStart={stopDrag} onClick={(e) => e.stopPropagation()}>
            <div className="bg-accent px-4 py-3">
              <input
                value={c.prompt}
                onChange={(e) => updateStickerContent("question", { prompt: e.target.value })}
                placeholder="Ask me anything"
                autoFocus
                className="w-full text-sm font-semibold text-white text-center bg-transparent outline-none placeholder:text-white/50"
              />
            </div>
            <div className="bg-background px-3 pb-3 pt-2">
              <div className="bg-card rounded-full px-3 py-2 text-sm text-muted text-center">Reply below...</div>
            </div>
          </div>
        );
      }
      case "hashtag": {
        const c = stickerContent.hashtag;
        if (!isSelected) return <span className="text-accent text-xs font-semibold">#{c.tag || "trending"}</span>;
        return (
          <span className="relative" onMouseDown={stopDrag} onTouchStart={stopDrag}>
            <button type="button" onClick={() => setShowHashtagPicker(true)} className="text-accent text-xs font-semibold">
              #{c.tag || "trending"}
            </button>
            {showHashtagPicker && (
              <HashtagPicker
                value={c.tag}
                onSelect={(tag) => { updateStickerContent("hashtag", { tag }); setShowHashtagPicker(false); }}
                onClose={() => setShowHashtagPicker(false)}
              />
            )}
          </span>
        );
      }
      case "link": {
        const c = stickerContent.link;
        if (!isSelected) return (<><Link2 className="w-3 h-3 text-accent" /><span className="text-xs font-medium text-foreground">Link</span></>);
        return (
          <span className="flex items-center gap-1" onMouseDown={stopDrag} onTouchStart={stopDrag}>
            <Link2 className="w-3 h-3 text-accent flex-shrink-0" />
            <input
              value={c.url}
              onChange={(e) => updateStickerContent("link", { url: e.target.value })}
              placeholder="https://..."
              onClick={(e) => e.stopPropagation()}
              onFocus={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              className="w-32 bg-transparent text-xs font-medium text-foreground outline-none"
            />
          </span>
        );
      }
      case "music": {
        const c = stickerContent.music;
        if (!isSelected) return (<><Activity className="w-3 h-3 text-white" /><span className="text-xs font-medium text-white">{c.title ? `${c.title}${c.artist ? ` — ${c.artist}` : ""}` : "Add music"}</span></>);
        return (
          <span className="relative" onMouseDown={stopDrag} onTouchStart={stopDrag}>
            <button type="button" onClick={() => setShowMusicPicker(true)} className="flex items-center gap-1.5 text-xs font-medium text-white">
              <Activity className="w-3 h-3 flex-shrink-0" />
              {c.title ? `${c.title}${c.artist ? ` — ${c.artist}` : ""}` : "Choose music"}
            </button>
            {showMusicPicker && (
              <MusicPicker
                onSelect={(data) => { updateStickerContent("music", data); setShowMusicPicker(false); }}
                onClose={() => setShowMusicPicker(false)}
              />
            )}
          </span>
        );
      }
      case "mention": {
        const c = stickerContent.mention;
        if (c.handle) return <span className="text-xs font-medium text-foreground">@{c.handle}</span>;
        if (!isSelected) return <span className="text-xs font-medium text-foreground">@username</span>;
        return (
          <span className="relative" onMouseDown={stopDrag} onTouchStart={stopDrag}>
            <button type="button" onClick={() => setShowMentionPicker(true)} className="text-xs font-medium text-foreground">Tag someone</button>
            {showMentionPicker && (
              <MentionPicker
                excludeUserId={currentUserId}
                onSelect={(u) => { updateStickerContent("mention", { userId: u.id, handle: u.handle, name: u.name, avatar: u.avatar }); setShowMentionPicker(false); }}
                onClose={() => setShowMentionPicker(false)}
              />
            )}
          </span>
        );
      }
      case "time":
        return <span className="text-foreground text-xs font-semibold">{new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit", hour12: true })}</span>;
      default:
        return null;
    }
  };

  const [activePanel, setActivePanel] = useState<"text" | "stickers" | "location" | null>(null);

  return (
    <div className="fixed inset-0 z-[200] bg-black flex flex-col lg:flex-row lg:items-center lg:justify-center lg:bg-black/80 lg:backdrop-blur-md lg:p-4" onClick={onClose}>
      {/* This hidden input is a direct child of the backdrop above (shared by
          both the mobile and desktop layouts below, which render side by side
          via responsive classes rather than conditionally). storyFileRef.click()
          dispatches a real click on it to open the OS file picker, which bubbles
          like any other click — stopPropagation here keeps that from reaching
          the backdrop's onClose and closing the whole editor the moment "Add
          photo" is clicked. */}
      <input
        ref={storyFileRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleStoryFileSelect}
        onClick={(e) => e.stopPropagation()}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />

      {/* ── MOBILE: Full-screen story canvas ── */}
      <div className="flex-1 lg:hidden flex flex-col relative" onClick={(e) => e.stopPropagation()}>
        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-3 pt-3 pb-8" style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.5), transparent)" }}>
          <button onClick={onClose} className="p-2 rounded-full bg-black/30 backdrop-blur-sm"><X className="w-5 h-5 text-white" /></button>
          <div className="flex items-center gap-1.5">
            <button onClick={() => setActivePanel(activePanel === "text" ? null : "text")} className={`p-2 rounded-full backdrop-blur-sm ${activePanel === "text" ? "bg-background text-foreground" : "bg-black/30 text-white"}`}>
              <Bold className="w-5 h-5" />
            </button>
            <button onClick={() => setActivePanel(activePanel === "stickers" ? null : "stickers")} className={`p-2 rounded-full backdrop-blur-sm ${activePanel === "stickers" ? "bg-background text-foreground" : "bg-black/30 text-white"}`}>
              <Smile className="w-5 h-5" />
            </button>
            <button onClick={() => setActivePanel(activePanel === "location" ? null : "location")} className={`p-2 rounded-full backdrop-blur-sm ${activePanel === "location" || storyLocation ? "bg-background text-foreground" : "bg-black/30 text-white"}`}>
              <MapPin className="w-5 h-5" />
            </button>
            <button onClick={() => storyFileRef.current?.click()} className="p-2 rounded-full bg-black/30 backdrop-blur-sm text-white">
              <ImagePlus className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Canvas */}
        <div
          data-story-canvas
          className="flex-1 relative select-none overflow-hidden"
          onMouseMove={handleImgDragMove}
          onMouseUp={handleImgDragEnd}
          onMouseLeave={handleImgDragEnd}
          onTouchMove={handleImgDragMove}
          onTouchEnd={handleImgDragEnd}
          onWheel={handleImgWheel}
          onClick={() => { setSelectedElement(null); setActivePanel(null); }}
        >
          {uploadedMedia.length > 0 ? (
            <div
              className="absolute inset-0 cursor-grab active:cursor-grabbing bg-black"
              onMouseDown={handleImgDragStart}
              onTouchStart={handleImgDragStart}
            >
              <Image
                src={uploadedMedia[0]}
                alt="Story"
                fill
                unoptimized
                className={`${imgFit === "contain" ? "object-contain" : "object-cover"} pointer-events-none`}
                style={{ transform: `translate(${imgPos.x}px, ${imgPos.y}px) scale(${imgPos.scale})` }}
              />
            </div>
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-[#667eea] via-[#64b3f4] to-[#f093fb] flex flex-col items-center justify-center gap-3">
              {uploading ? (
                <Loader2 className="w-10 h-10 text-white/70 animate-spin" />
              ) : (
                <button onClick={(e) => { e.stopPropagation(); storyFileRef.current?.click(); }} className="flex flex-col items-center gap-2">
                  <ImagePlus className="w-10 h-10 text-white/70" />
                  <span className="text-white/70 text-sm font-medium">Tap to add photo</span>
                </button>
              )}
            </div>
          )}

          {/* Stickers on canvas */}
          {stickerEl("poll", renderStickerBody("poll"), "rounded-2xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.22)]")}
          {stickerEl("question", renderStickerBody("question"), "rounded-2xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.22)]")}
          {storyLocation && stickerEl("location", <><MapPin className="w-3 h-3 text-accent" /><span className="text-xs font-medium text-foreground">{storyLocation}</span></>, "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]", true)}
          {stickerEl("time", renderStickerBody("time"), "bg-background rounded-full px-3 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
          {stickerEl("hashtag", renderStickerBody("hashtag"), "bg-background rounded-full px-3 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
          {stickerEl("mention", renderStickerBody("mention"), "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
          {stickerEl("link", renderStickerBody("link"), "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
          {stickerEl("music", renderStickerBody("music"), "bg-black/80 backdrop-blur-md rounded-full px-3 py-1.5 flex items-center gap-2 shadow-[0_2px_12px_rgba(0,0,0,0.35)]")}

          {textOverlay && (
            <div
              className={`absolute touch-none cursor-move px-2 py-1 rounded ${selectedElement === "text" ? "ring-2 ring-white/50 bg-black/20" : ""}`}
              style={{
                left: `${elementPositions.text?.x || 50}%`, top: `${elementPositions.text?.y || 50}%`,
                transform: `translate(-50%, -50%) rotate(${elementPositions.text?.rotation ?? 0}deg) scale(${elementPositions.text?.scale || 1})`,
                textAlign: textStyle.align, opacity: elementPositions.text?.opacity ?? 1,
                zIndex: 20 + (elementPositions.text?.zIndex ?? 20),
                filter: (elementPositions.text?.blur ?? 0) > 0 ? `blur(${elementPositions.text?.blur}px)` : undefined,
                minWidth: "220px", willChange: "transform",
                ...(textBackgroundColor ? { backgroundColor: textBackgroundColor } : {}),
              }}
              {...bindGesture("text")}
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => { e.stopPropagation(); setSelectedElement("text"); }}
            >
              <p className={`w-full text-lg drop-shadow-lg ${textStyle.bold ? "font-bold" : "font-medium"} ${textStyle.italic ? "italic" : ""}`} style={{ color: textColor, textAlign: textStyle.align }}>{textOverlay}</p>
              {selectedElement === "text" && (
                <StoryElementToolbar
                  opacity={elementPositions.text?.opacity ?? 1}
                  blur={elementPositions.text?.blur ?? 0}
                  showTransform
                  onOpacityChange={(val) => setElementOpacity("text", val)}
                  onBlurChange={(val) => setElementBlur("text", val)}
                  onReorder={(dir) => reorderElement("text", dir)}
                />
              )}
            </div>
          )}
        </div>

        {/* Text panel (slides up) */}
        {activePanel === "text" && (
          <div className="absolute bottom-0 left-0 right-0 z-40 bg-black/80 backdrop-blur-md rounded-t-2xl p-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-1 mb-3 overflow-x-auto">
              <button onClick={() => setTextStyle(s => ({ ...s, bold: !s.bold }))} className={`p-2 rounded-lg ${textStyle.bold ? "bg-background text-foreground" : "text-white/70"}`}><Bold className="w-4 h-4" /></button>
              <button onClick={() => setTextStyle(s => ({ ...s, italic: !s.italic }))} className={`p-2 rounded-lg ${textStyle.italic ? "bg-background text-foreground" : "text-white/70"}`}><Italic className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-white/20 mx-1" />
              <button onClick={() => setTextStyle(s => ({ ...s, align: "left" }))} className={`p-2 rounded-lg ${textStyle.align === "left" ? "bg-background text-foreground" : "text-white/70"}`}><AlignLeft className="w-4 h-4" /></button>
              <button onClick={() => setTextStyle(s => ({ ...s, align: "center" }))} className={`p-2 rounded-lg ${textStyle.align === "center" ? "bg-background text-foreground" : "text-white/70"}`}><AlignCenter className="w-4 h-4" /></button>
              <button onClick={() => setTextStyle(s => ({ ...s, align: "right" }))} className={`p-2 rounded-lg ${textStyle.align === "right" ? "bg-background text-foreground" : "text-white/70"}`}><AlignRight className="w-4 h-4" /></button>
              <div className="w-px h-5 bg-white/20 mx-1" />
              {textColors.map(color => (
                <button key={color} onClick={() => setTextColor(color)} className={`w-7 h-7 rounded-full border-2 ${textColor === color ? "border-background scale-110" : "border-transparent"}`} style={{ backgroundColor: color }} />
              ))}
            </div>
            <div className="flex items-center gap-1 mb-3 overflow-x-auto">
              <span className="text-white/50 text-[10px] font-medium flex-shrink-0 mr-1">Background</span>
              <button onClick={() => setTextBackgroundColor(null)} className={`w-6 h-6 rounded-full border-2 flex items-center justify-center ${!textBackgroundColor ? "border-background" : "border-white/30"}`}>
                <div className="w-full h-full rounded-full bg-[repeating-linear-gradient(45deg,transparent,transparent_2px,#F44444_2px,#F44444_3px)]" />
              </button>
              {textColors.map(color => (
                <button key={color} onClick={() => setTextBackgroundColor(color)} className={`w-6 h-6 rounded-full border-2 ${textBackgroundColor === color ? "border-background scale-110" : "border-transparent"}`} style={{ backgroundColor: color }} />
              ))}
            </div>
            <textarea
              value={textOverlay}
              onChange={(e) => setTextOverlay(e.target.value)}
              placeholder="Add text..."
              autoFocus
              className="w-full bg-white/10 text-white text-sm rounded-xl px-3 py-2.5 resize-none outline-none placeholder:text-white/40 min-h-[60px]"
            />
          </div>
        )}

        {/* Stickers panel (slides up) */}
        {activePanel === "stickers" && (
          <div className="absolute bottom-0 left-0 right-0 z-40 bg-black/80 backdrop-blur-md rounded-t-2xl p-4" onClick={(e) => e.stopPropagation()}>
            <div className="grid grid-cols-4 gap-2">
              {stickers.map(sticker => (
                <button key={sticker.id} onClick={() => toggleSticker(sticker.id)} className={`flex flex-col items-center gap-1.5 p-3 rounded-xl transition-all ${activeStickers.includes(sticker.id) ? "bg-accent-strong text-white" : "bg-white/10 text-white/70"}`}>
                  <sticker.icon className="w-5 h-5" /><span className="text-[10px] font-medium">{sticker.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Location panel (slides up) */}
        {activePanel === "location" && (
          <div className="absolute bottom-0 left-0 right-0 z-40 bg-black/80 backdrop-blur-md rounded-t-2xl p-4" onClick={(e) => e.stopPropagation()}>
            <input
              type="text"
              value={storyLocation}
              onChange={(e) => { setStoryLocation(e.target.value); setLocationGeo(null); }}
              placeholder="Search for a location..."
              autoFocus
              className="w-full bg-white/10 text-white text-sm rounded-xl px-3 py-2.5 outline-none placeholder:text-white/40 mb-3"
            />
            {placeSearchLoading ? (
              <div className="flex justify-center py-3">
                <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
              </div>
            ) : placeSearchStatus === "not-configured" ? (
              <p className="text-white/50 text-xs text-center py-2">Location search isn't set up yet — you can still type a location manually.</p>
            ) : placeSearchStatus === "failed" ? (
              <div className="text-center py-2">
                <p className="text-white/50 text-xs mb-1.5">Location search is temporarily unavailable — you can still type it manually.</p>
                <button onClick={retryPlaceSearch} className="text-white/70 text-xs underline underline-offset-2">Retry</button>
              </div>
            ) : placeSuggestions.length > 0 ? (
              <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                {placeSuggestions.map((s) => (
                  <button key={s.placeId} onClick={() => { selectPlace(s); setActivePanel(null); }} className="flex items-center gap-2 px-2.5 py-2 rounded-lg bg-white/5 hover:bg-white/15 text-left transition-colors">
                    <MapPin className="w-3.5 h-3.5 text-white/50 flex-shrink-0" />
                    <span className="text-white text-xs truncate">{s.description}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {storyLocation && (
              <div className="flex items-center gap-2 mt-3">
                <button onClick={() => setActivePanel(null)} className="flex-1 py-2 rounded-full bg-accent-strong text-white text-xs font-medium">Done</button>
                <button onClick={() => { setStoryLocation(""); setLocationGeo(null); }} className="px-3 py-2 rounded-full bg-white/10 text-white/70 text-xs">Clear</button>
              </div>
            )}
          </div>
        )}

        {/* Image controls — show when image is loaded and no panel is open */}
        {uploadedMedia.length > 0 && !activePanel && !selectedElement && (
          <div className="absolute left-3 bottom-16 z-30 flex flex-col gap-1.5">
            <button onClick={() => setImgFit(f => f === "contain" ? "cover" : "contain")} className={`w-8 h-8 rounded-full backdrop-blur-sm flex items-center justify-center text-[11px] font-bold ${imgFit === "cover" ? "bg-background text-foreground" : "bg-black/40 text-white"}`}>
              {imgFit === "contain" ? "Fill" : "Fit"}
            </button>
            <button onClick={() => setImgPos(prev => ({ ...prev, scale: Math.min(3, prev.scale + 0.15) }))} className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-white text-lg font-bold">+</button>
            <button onClick={() => setImgPos(prev => ({ ...prev, scale: Math.max(0.5, prev.scale - 0.15) }))} className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-white text-lg font-bold">−</button>
            <button onClick={() => { setImgPos({ x: 0, y: 0, scale: 1 }); setImgFit("contain"); }} className="w-8 h-8 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center text-white text-[10px] font-medium">1:1</button>
          </div>
        )}

        {/* Bottom bar */}
        {!activePanel && (
          <div className="absolute bottom-0 left-0 right-0 z-30 px-3 pb-safe pt-2" style={{ paddingBottom: "max(env(safe-area-inset-bottom), 12px)", background: "linear-gradient(to top, rgba(0,0,0,0.5), transparent)" }}>
            {(uploadError || postError) && (
              <p className="text-white/90 bg-black/50 rounded-lg px-3 py-1.5 text-xs mb-2">{uploadError || postError}</p>
            )}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button onClick={() => setVisibility(v => v === "public" ? "circle" : "public")} className="px-3 py-1.5 rounded-full bg-black/30 backdrop-blur-sm text-white text-xs font-medium">
                  {visibility === "public" ? "Public" : "Circle"}
                </button>
                <button onClick={() => { refreshDrafts(); setShowDrafts(v => !v); }} className={`px-3 py-1.5 rounded-full backdrop-blur-sm text-xs font-medium ${drafts.length > 0 ? "bg-white/30 text-white" : "bg-black/30 text-white/50"}`}>
                  Drafts{drafts.length > 0 ? ` (${drafts.length})` : ""}
                </button>
              </div>
              <div className="flex items-center gap-2">
                {uploadedMedia.length > 0 && (
                  <button onClick={handleSaveDraft} disabled={savingDraft} className="px-3 py-1.5 rounded-full bg-white/20 backdrop-blur-sm text-white text-xs font-medium disabled:opacity-40">
                    {draftSaved ? "Saved!" : savingDraft ? "Saving..." : "Save Draft"}
                  </button>
                )}
                <button onClick={handlePostStory} disabled={!uploadedMedia.length || posting} className="px-5 py-2 rounded-full bg-accent-strong text-white text-sm font-medium disabled:opacity-40 flex items-center gap-1.5">
                  {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {uploading ? "Uploading..." : posting ? "Posting..." : "Post"}
                </button>
              </div>
            </div>

            {/* Drafts drawer */}
            {showDrafts && (
              <div className="mt-3 bg-black/80 backdrop-blur-md rounded-xl p-3 max-h-[200px] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-white text-xs font-semibold">Your Drafts</span>
                  <button onClick={() => setShowDrafts(false)} className="text-white/50 text-xs">Close</button>
                </div>
                {drafts.length === 0 ? (
                  <p className="text-white/40 text-xs text-center py-4">No drafts yet. Use "Save Draft" to save your story for later.</p>
                ) : (
                  <div className="flex gap-2 overflow-x-auto">
                    {drafts.map(d => (
                      <div key={d.id} className="flex-shrink-0 relative w-16 h-24 rounded-lg overflow-hidden group">
                        <button onClick={() => handleEditDraft(d)} className="w-full h-full">
                          <img src={d.imageUrl} alt="" className="object-cover w-full h-full" />
                          <div className="absolute inset-0 bg-black/30 group-hover:bg-black/50 transition-colors flex flex-col items-center justify-center gap-1">
                            <Pencil className="w-3.5 h-3.5 text-white" />
                            <span className="text-[11px] text-white font-medium">Edit</span>
                          </div>
                        </button>
                        <button onClick={(e) => handleDeleteDraft(d.id, e)} className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/60 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <X className="w-2.5 h-2.5 text-white" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── DESKTOP: Split panel layout ── */}
      <div className="hidden lg:flex relative bg-background rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden animate-scale-in flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-subtle flex-shrink-0">
          <span className="text-lg font-semibold text-foreground">{editingDraftId ? "Edit Draft" : "Create Story"}</span>
          <button onClick={onClose} className="p-1.5 hover:bg-card rounded-lg transition-colors"><X className="w-5 h-5 text-muted" /></button>
        </div>
        <div className="flex flex-row flex-1 overflow-hidden">
          <div className="w-[360px] flex-shrink-0 p-6 overflow-y-auto">
            <div
              data-story-canvas
              className="relative w-full aspect-[9/16] max-h-[min(60vh,500px)] rounded-2xl overflow-hidden bg-black select-none cursor-grab active:cursor-grabbing"
              onMouseMove={handleImgDragMove}
              onMouseUp={handleImgDragEnd}
              onMouseLeave={handleImgDragEnd}
              onMouseDown={uploadedMedia.length > 0 ? handleImgDragStart : undefined}
              onWheel={handleImgWheel}
              onClick={() => setSelectedElement(null)}
            >
              {uploadedMedia.length > 0 ? (
                <Image src={uploadedMedia[0]} alt="Story background" fill sizes="100vw" unoptimized className={`${imgFit === "contain" ? "object-contain" : "object-cover"} pointer-events-none`} style={{ transform: `translate(${imgPos.x}px, ${imgPos.y}px) scale(${imgPos.scale})` }} />
              ) : (
                <>
                  <div className="absolute inset-0 bg-gradient-to-br from-[#667eea] via-[#64b3f4] to-[#f093fb]" />
                  <button onClick={() => storyFileRef.current?.click()} className="absolute inset-0 flex flex-col items-center justify-center gap-2 z-10 cursor-pointer">
                    {uploading ? <Loader2 className="w-8 h-8 text-white/70 animate-spin" /> : <><ImagePlus className="w-8 h-8 text-white/70" /><span className="text-white/70 text-xs font-medium">Click to add photo</span></>}
                  </button>
                </>
              )}
              <div className="absolute top-3 left-3 flex items-center gap-2 z-10 pointer-events-none">
                <Avatar src={userProfile?.avatar} name={userProfile?.name} size={32} className="ring-2 ring-white/50" />
                <div><div className="flex items-center gap-0.5"><span className="text-white text-xs font-semibold drop-shadow-md">{userProfile?.name || "You"}</span>{userProfile?.verified && <VerifiedBadge className="scale-50" />}</div></div>
              </div>
              {stickerEl("poll", renderStickerBody("poll"), "rounded-2xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.22)]")}
              {stickerEl("question", renderStickerBody("question"), "rounded-2xl overflow-hidden shadow-[0_2px_16px_rgba(0,0,0,0.22)]")}
              {storyLocation && stickerEl("location", <><MapPin className="w-3 h-3 text-accent" /><span className="text-xs font-medium text-foreground">{storyLocation}</span></>, "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]", true)}
              {stickerEl("time", renderStickerBody("time"), "bg-background rounded-full px-3 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
              {stickerEl("hashtag", renderStickerBody("hashtag"), "bg-background rounded-full px-3 py-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
              {stickerEl("mention", renderStickerBody("mention"), "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
              {stickerEl("link", renderStickerBody("link"), "bg-background rounded-full px-3 py-1.5 flex items-center gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)]")}
              {stickerEl("music", renderStickerBody("music"), "bg-black/80 backdrop-blur-md rounded-full px-3 py-1.5 flex items-center gap-2 shadow-[0_2px_12px_rgba(0,0,0,0.35)]")}
              {textOverlay && (
                <div
                  className={`absolute touch-none cursor-move px-1.5 py-0.5 rounded ${selectedElement === "text" ? "ring-2 ring-white/50 bg-black/20" : ""}`}
                  style={{
                    left: `${elementPositions.text?.x || 50}%`, top: `${elementPositions.text?.y || 50}%`,
                    transform: `translate(-50%, -50%) rotate(${elementPositions.text?.rotation ?? 0}deg) scale(${elementPositions.text?.scale || 1})`,
                    textAlign: textStyle.align, opacity: elementPositions.text?.opacity ?? 1,
                    zIndex: 20 + (elementPositions.text?.zIndex ?? 20),
                    minWidth: "220px", willChange: "transform",
                    filter: (elementPositions.text?.blur ?? 0) > 0 ? `blur(${elementPositions.text?.blur}px)` : undefined,
                    ...(textBackgroundColor ? { backgroundColor: textBackgroundColor } : {}),
                  }}
                  {...bindGesture("text")}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  onClick={(e) => { e.stopPropagation(); setSelectedElement("text"); }}
                >
                  <p className={`w-full text-sm drop-shadow-lg ${textStyle.bold ? "font-bold" : "font-medium"} ${textStyle.italic ? "italic" : ""}`} style={{ color: textColor, textAlign: textStyle.align }}>{textOverlay}</p>
                  {selectedElement === "text" && (
                    <StoryElementToolbar
                      opacity={elementPositions.text?.opacity ?? 1}
                      blur={elementPositions.text?.blur ?? 0}
                      showTransform
                      onOpacityChange={(val) => setElementOpacity("text", val)}
                      onBlurChange={(val) => setElementBlur("text", val)}
                      onReorder={(dir) => reorderElement("text", dir)}
                    />
                  )}
                </div>
              )}
            </div>
            {/* Image position controls — below preview */}
            {uploadedMedia.length > 0 && (
              <div className="flex items-center justify-between mt-3">
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setImgFit(f => f === "contain" ? "cover" : "contain")} className={`px-3 py-1 text-xs font-medium rounded-full transition-colors ${imgFit === "cover" ? "bg-accent-strong text-white" : "bg-card text-muted-strong hover:bg-card-hover"}`}>
                    {imgFit === "contain" ? "Fill" : "Fit"}
                  </button>
                  <button onClick={() => { setImgPos({ x: 0, y: 0, scale: 1 }); setImgFit("contain"); }} className="px-3 py-1 text-xs font-medium rounded-full bg-card text-muted-strong hover:bg-card-hover">
                    Reset
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => setImgPos(prev => ({ ...prev, scale: Math.max(0.3, prev.scale - 0.15) }))} className="w-7 h-7 rounded-full bg-card hover:bg-card-hover flex items-center justify-center text-muted-strong text-sm font-bold">−</button>
                  <span className="text-xs text-muted w-10 text-center">{Math.round(imgPos.scale * 100)}%</span>
                  <button onClick={() => setImgPos(prev => ({ ...prev, scale: Math.min(3, prev.scale + 0.15) }))} className="w-7 h-7 rounded-full bg-card hover:bg-card-hover flex items-center justify-center text-muted-strong text-sm font-bold">+</button>
                </div>
              </div>
            )}
            {!uploadedMedia.length && <p className="text-xs text-muted text-center mt-2">Upload a photo to start</p>}
            {uploadedMedia.length > 0 && <p className="text-[10px] text-muted text-center mt-1.5">Drag to reposition, scroll to zoom</p>}
          </div>
          <div className="flex-1 p-6 overflow-y-auto border-l border-subtle">
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-foreground mb-3">Media</h3>
              <div className="flex gap-2 flex-wrap">
                <button onClick={() => storyFileRef.current?.click()} className="w-24 h-20 rounded-xl border-2 border-dashed border-border hover:border-border-strong transition-colors flex flex-col items-center justify-center gap-1 text-muted cursor-pointer">
                  {uploading ? <Loader2 className="w-5 h-5 animate-spin" /> : <><ImagePlus className="w-5 h-5" /><span className="text-xs">Add media</span></>}
                </button>
                {uploadedMedia.map((media, index) => (
                  <div key={index} className="relative w-24 h-20 rounded-xl overflow-hidden ring-2 ring-accent">
                    <img src={media} alt="" className="object-cover w-full h-full" />
                    <button onClick={() => setUploadedMedia(prev => prev.filter((_, i) => i !== index))} className="absolute top-1 right-1 w-5 h-5 bg-muted-strong hover:bg-muted rounded-full flex items-center justify-center cursor-pointer"><X className="w-3 h-3 text-white" /></button>
                  </div>
                ))}
              </div>
              {uploadError && <p className="text-xs text-accent mt-2">{uploadError}</p>}
            </div>
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-foreground mb-3">Text Overlay</h3>
              <div className="flex items-center gap-1 mb-3 flex-wrap">
                <button onClick={() => setTextStyle(s => ({ ...s, bold: !s.bold }))} className={`p-2 rounded-lg ${textStyle.bold ? "bg-accent-strong text-white" : "hover:bg-card text-muted-strong"}`}><Bold className="w-4 h-4" /></button>
                <button onClick={() => setTextStyle(s => ({ ...s, italic: !s.italic }))} className={`p-2 rounded-lg ${textStyle.italic ? "bg-accent-strong text-white" : "hover:bg-card text-muted-strong"}`}><Italic className="w-4 h-4" /></button>
                <div className="w-px h-6 bg-border mx-1" />
                <button onClick={() => setTextStyle(s => ({ ...s, align: "left" }))} className={`p-2 rounded-lg ${textStyle.align === "left" ? "bg-accent-strong text-white" : "hover:bg-card text-muted-strong"}`}><AlignLeft className="w-4 h-4" /></button>
                <button onClick={() => setTextStyle(s => ({ ...s, align: "center" }))} className={`p-2 rounded-lg ${textStyle.align === "center" ? "bg-accent-strong text-white" : "hover:bg-card text-muted-strong"}`}><AlignCenter className="w-4 h-4" /></button>
                <button onClick={() => setTextStyle(s => ({ ...s, align: "right" }))} className={`p-2 rounded-lg ${textStyle.align === "right" ? "bg-accent-strong text-white" : "hover:bg-card text-muted-strong"}`}><AlignRight className="w-4 h-4" /></button>
                <div className="w-px h-6 bg-border mx-1" />
                {textColors.map(color => (
                  <button key={color} onClick={() => setTextColor(color)} className={`w-6 h-6 rounded-full border-2 ${textColor === color ? "border-accent scale-110" : "border-transparent"}`} style={{ backgroundColor: color, boxShadow: color === "#ffffff" ? "inset 0 0 0 1px #e5e5e5" : undefined }} />
                ))}
              </div>
              <div className="flex items-center gap-1 mb-3 flex-wrap">
                <span className="text-muted text-[11px] font-medium mr-1">Background</span>
                <button onClick={() => setTextBackgroundColor(null)} className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${!textBackgroundColor ? "border-accent" : "border-border"}`}>
                  <div className="w-full h-full rounded-full bg-[repeating-linear-gradient(45deg,transparent,transparent_2px,#F44444_2px,#F44444_3px)]" />
                </button>
                {textColors.map(color => (
                  <button key={color} onClick={() => setTextBackgroundColor(color)} className={`w-5 h-5 rounded-full border-2 ${textBackgroundColor === color ? "border-accent scale-110" : "border-transparent"}`} style={{ backgroundColor: color, boxShadow: color === "#ffffff" ? "inset 0 0 0 1px #e5e5e5" : undefined }} />
                ))}
              </div>
              <textarea value={textOverlay} onChange={(e) => setTextOverlay(e.target.value)} placeholder="Add text to your story..." className="w-full bg-subtle rounded-xl p-4 text-sm text-foreground resize-none outline-none min-h-[80px]" style={{ textAlign: textStyle.align }} />
            </div>
            {/* Location */}
            <div className="mb-6">
              <h3 className="text-sm font-semibold text-foreground mb-3">Location</h3>
              <input
                type="text"
                value={storyLocation}
                onChange={(e) => { setStoryLocation(e.target.value); setLocationGeo(null); }}
                placeholder="Search for a location..."
                className="w-full bg-subtle rounded-xl px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted mb-2"
              />
              {placeSearchLoading ? (
                <div className="flex justify-center py-2">
                  <div className="w-4 h-4 border-2 border-subtle border-t-accent rounded-full animate-spin" />
                </div>
              ) : placeSearchStatus === "not-configured" ? (
                <p className="text-muted text-xs">Location search isn't set up yet — you can still type a location manually.</p>
              ) : placeSearchStatus === "failed" ? (
                <div>
                  <p className="text-muted text-xs mb-1">Location search is temporarily unavailable — you can still type it manually.</p>
                  <button onClick={retryPlaceSearch} className="text-accent text-xs underline underline-offset-2">Retry</button>
                </div>
              ) : placeSuggestions.length > 0 ? (
                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {placeSuggestions.map((s) => (
                    <button key={s.placeId} onClick={() => selectPlace(s)} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-subtle text-left transition-colors">
                      <MapPin className="w-3.5 h-3.5 text-muted flex-shrink-0" />
                      <span className="text-xs text-foreground truncate">{s.description}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="mb-6">
              <h3 className="text-sm font-semibold text-foreground mb-3">Stickers & Elements</h3>
              <div className="grid grid-cols-4 gap-2">
                {stickers.map(sticker => (
                  <button key={sticker.id} onClick={() => toggleSticker(sticker.id)} className={`flex flex-col items-center gap-1.5 p-3 rounded-xl transition-all cursor-pointer ${activeStickers.includes(sticker.id) ? "bg-accent-strong text-white" : "bg-subtle text-muted-strong hover:bg-card"}`}>
                    <sticker.icon className="w-5 h-5" /><span className="text-xs font-medium">{sticker.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between px-6 py-4 border-t border-subtle flex-shrink-0">
          <div className="flex items-center gap-2">
            <button onClick={() => setVisibility("public")} className={`px-4 py-2 text-sm font-medium rounded-full transition-all cursor-pointer ${visibility === "public" ? "bg-accent-strong text-white" : "bg-background text-muted-strong border border-border"}`}>Public</button>
            <button onClick={() => setVisibility("circle")} className={`px-4 py-2 text-sm font-medium rounded-full transition-all cursor-pointer ${visibility === "circle" ? "bg-accent-strong text-white" : "bg-background text-muted-strong border border-border"}`}>Circle only</button>
          </div>
          <div className="flex items-center gap-2">
            {(uploadError || postError) && (
              <span className="text-xs text-accent">{uploadError || postError}</span>
            )}
            {draftSaved && (
              <span className="text-xs text-[#22c55e] font-medium">Draft saved</span>
            )}
            <button onClick={() => { refreshDrafts(); setShowDrafts(v => !v); }} className={`px-3 py-2 text-sm font-medium rounded-full cursor-pointer transition-colors ${drafts.length > 0 ? "text-muted-strong border border-border hover:bg-card" : "text-muted border border-border hover:bg-card"}`}>
              Drafts{drafts.length > 0 ? ` (${drafts.length})` : ""}
            </button>
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-muted-strong border border-border rounded-full hover:bg-card cursor-pointer">Cancel</button>
            {uploadedMedia.length > 0 && (
              <button onClick={handleSaveDraft} disabled={savingDraft} className="px-4 py-2 text-sm font-medium text-muted-strong border border-border rounded-full hover:bg-card cursor-pointer disabled:opacity-40 flex items-center gap-1.5">
                {savingDraft && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {draftSaved ? "Saved!" : savingDraft ? "Saving..." : "Save Draft"}
              </button>
            )}
            <button onClick={handlePostStory} disabled={!uploadedMedia.length || posting} className="px-5 py-2 text-sm font-medium bg-accent-strong text-white rounded-full hover:bg-accent-strong-hover cursor-pointer disabled:opacity-40 flex items-center gap-1.5">
              {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {posting ? "Posting..." : "Post Story"}
            </button>
          </div>
        </div>

        {/* Drafts panel — desktop */}
        {showDrafts && (
          <div className="px-6 py-3 border-t border-subtle flex-shrink-0">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold text-foreground">Drafts</span>
              <button onClick={() => setShowDrafts(false)} className="text-xs text-muted hover:text-foreground">Close</button>
            </div>
            {drafts.length === 0 ? (
              <p className="text-muted text-xs text-center py-4">No drafts yet. Upload an image and click "Save Draft" to save for later.</p>
            ) : (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {drafts.map(d => (
                  <div key={d.id} className={`flex-shrink-0 relative w-20 h-28 rounded-xl overflow-hidden group cursor-pointer border transition-colors ${editingDraftId === d.id ? "border-accent ring-2 ring-accent/20" : "border-border hover:border-accent"}`}>
                    <button onClick={() => handleEditDraft(d)} className="w-full h-full">
                      <img src={d.imageUrl} alt="" className="object-cover w-full h-full" />
                      <div className="absolute inset-0 bg-black/20 group-hover:bg-black/40 transition-colors flex flex-col items-center justify-center gap-1">
                        <Pencil className="w-4 h-4 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                        <span className="text-white text-[10px] font-medium opacity-0 group-hover:opacity-100 transition-opacity">Edit</span>
                      </div>
                    </button>
                    <button onClick={(e) => handleDeleteDraft(d.id, e)} className="absolute top-1 right-1 w-5 h-5 bg-black/60 hover:bg-black/80 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <X className="w-3 h-3 text-white" />
                    </button>
                    {d.textOverlay && <span className="absolute bottom-1 left-1 right-1 text-[11px] text-white truncate drop-shadow pointer-events-none">{d.textOverlay}</span>}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const HASHTAG_SUGGESTIONS = [
  "article", "news", "technology", "business", "sports", "politics",
  "entertainment", "health", "science", "travel", "food", "finance",
  "startup", "culture", "education", "environment", "innovation",
  "lifestyle", "trending", "breaking", "opinion", "analysis",
  "interview", "exclusive", "world", "economy", "markets", "climate",
  "design", "developer", "ai", "crypto", "investing", "marketing",
];

function extractHashtags(html: string): string[] {
  const div = document.createElement("div");
  div.innerHTML = html;
  const text = div.textContent || div.innerText || "";
  const matches = text.match(/#(\w+)/g) || [];
  return [...new Set(matches.map(m => m.slice(1).toLowerCase()))];
}

function CreatePostModal({ onClose }: { onClose: () => void }) {
  const { currentUserId, userProfile } = useContext(AuthContext);
  const [postContent, setPostContent] = useState("");
  const [charCount, setCharCount] = useState(0);
  const [hashtagQuery, setHashtagQuery] = useState<{ search: string } | null>(null);
  const [hashtagIndex, setHashtagIndex] = useState(0);
  const [visibility, setVisibility] = useState<"public" | "circle">("public");
  const [contentScope, setContentScope] = useState<"GLOBAL" | "REGIONAL" | "LOCAL">("GLOBAL");
  const [showScopeMenu, setShowScopeMenu] = useState(false);
  const scopeMenuRef = useRef<HTMLDivElement>(null);
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [posting, setPosting] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [showLocationInput, setShowLocationInput] = useState(false);
  const [location, setLocation] = useState("");
  const [locationSearch, setLocationSearch] = useState("");
  const [showDrafts, setShowDrafts] = useState(false);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [loadingDrafts, setLoadingDrafts] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const maxChars = 1000;
  const maxFiles = 10;

  // Crop state
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropPos, setCropPos] = useState({ x: 0, y: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [cropAspect, setCropAspect] = useState(1);
  const [cropPixelArea, setCropPixelArea] = useState<Area | null>(null);
  const [cropProcessing, setCropProcessing] = useState(false);

  // Close scope menu on outside click
  useEffect(() => {
    if (!showScopeMenu) return;
    const handler = (e: MouseEvent) => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(e.target as Node)) {
        setShowScopeMenu(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showScopeMenu]);

  // Walk backward from cursor inside a text node to find current #word
  const getHashAtCursor = (): string | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const node = range.endContainer;
    if (node.nodeType !== Node.TEXT_NODE) return null;
    const text = node.textContent || "";
    const pos = range.endOffset;
    // Walk back to find start of the current word
    let start = pos;
    while (start > 0 && !/[\s\n]/.test(text[start - 1])) start--;
    const word = text.slice(start, pos);
    if (word.startsWith("#")) return word.slice(1); // search term after #
    return null;
  };

  // Sync contentEditable text to state + detect hashtag trigger
  const handleEditorInput = () => {
    const el = editorRef.current;
    if (!el) return;
    setCharCount((el.innerText || "").length);
    setPostContent(el.innerHTML);
    const search = getHashAtCursor();
    if (search !== null) {
      setHashtagQuery({ search });
      setHashtagIndex(0);
    } else {
      setHashtagQuery(null);
    }
  };

  // Rich text commands
  const execFormat = (cmd: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, value);
  };

  const insertTextAtCursor = (text: string) => {
    editorRef.current?.focus();
    document.execCommand("insertText", false, text);
  };

  const selectHashtag = (tag: string) => {
    setHashtagQuery(null);
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const node = range.endContainer;
    if (node.nodeType !== Node.TEXT_NODE) return;
    const text = node.textContent || "";
    const pos = range.endOffset;
    // Same backward-walk as getHashAtCursor
    let start = pos;
    while (start > 0 && !/[\s\n]/.test(text[start - 1])) start--;
    if (text[start] !== "#") return;
    // Select from # to cursor and replace
    const newRange = document.createRange();
    newRange.setStart(node, start);
    newRange.setEnd(node, pos);
    sel.removeAllRanges();
    sel.addRange(newRange);
    document.execCommand("insertText", false, `#${tag} `);
    setCharCount((el.innerText || "").length);
    setPostContent(el.innerHTML);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!hashtagQuery) return;
    const filtered = HASHTAG_SUGGESTIONS.filter(t =>
      t.startsWith(hashtagQuery.search.toLowerCase())
    );
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHashtagIndex(i => (i + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHashtagIndex(i => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      selectHashtag(filtered[hashtagIndex] ?? filtered[0]);
    } else if (e.key === "Escape") {
      setHashtagQuery(null);
    }
  };

  const suggestedLocations = [
    "San Francisco, CA", "New York, NY", "London, UK", "Bangalore, India",
    "Mumbai, India", "Dubai, UAE", "Singapore", "Tokyo, Japan",
    "Berlin, Germany", "Austin, TX", "Seattle, WA", "Toronto, Canada",
    "Paris, France", "Sydney, Australia", "Los Angeles, CA",
  ];
  const filteredLocations = locationSearch.trim()
    ? suggestedLocations.filter(l => l.toLowerCase().includes(locationSearch.toLowerCase()))
    : suggestedLocations;

  const selectLocation = (loc: string) => {
    setLocation(loc);
    setShowLocationInput(false);
    setLocationSearch("");
  };

  const removeImage = (index: number) => {
    setUploadedImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files?.length) return;

    const firstFile = files[0];
    if (fileInputRef.current) fileInputRef.current.value = "";

    if (firstFile.type.startsWith("image/")) {
      if (firstFile.size > 10 * 1024 * 1024) {
        setUploadError("Image must be 10 MB or smaller.");
        setTimeout(() => setUploadError(null), 4000);
        return;
      }
      const src = URL.createObjectURL(firstFile);
      setCropSrc(src);
      setCropPos({ x: 0, y: 0 });
      setCropZoom(1);
      setCropAspect(1);
      setCropPixelArea(null);
      return;
    }

    // Videos upload directly without crop
    const oversized = Array.from(files).find(f => f.size > 100 * 1024 * 1024);
    if (oversized) {
      setUploadError("Video must be 100 MB or smaller.");
      setTimeout(() => setUploadError(null), 4000);
      return;
    }
    setUploading(true);
    try {
      const remaining = maxFiles - uploadedImages.length;
      const toUpload = Array.from(files).slice(0, remaining);
      const urls: string[] = [];
      for (const file of toUpload) {
        const result = await api.uploadFile(file, currentUserId, "videos");
        urls.push(result.url);
      }
      setUploadedImages(prev => [...prev, ...urls]);
    } catch (err) {
      console.error("Upload failed:", err);
    } finally {
      setUploading(false);
    }
  };

  const handleCropConfirm = async () => {
    if (!cropSrc || !cropPixelArea) return;
    setCropProcessing(true);
    try {
      const blob = await getCroppedBlob(cropSrc, cropPixelArea);
      setUploading(true);
      const result = await api.uploadFile(
        new File([blob], "post.jpg", { type: "image/jpeg" }),
        currentUserId,
        "posts"
      );
      setUploadedImages(prev => [...prev, result.url]);
    } catch (err) {
      console.error("Crop/upload failed:", err);
    } finally {
      URL.revokeObjectURL(cropSrc);
      setCropSrc(null);
      setCropPixelArea(null);
      setCropProcessing(false);
      setUploading(false);
    }
  };

  const handleCropCancel = () => {
    if (cropSrc) URL.revokeObjectURL(cropSrc);
    setCropSrc(null);
    setCropPixelArea(null);
  };

  const getPlainText = () => editorRef.current?.innerText?.trim() || "";
  const getHtml = () => editorRef.current?.innerHTML || "";

  const handlePost = async () => {
    const text = getPlainText();
    const html = getHtml();
    if ((!text && !uploadedImages.length) || posting) return;
    setPosting(true);
    try {
      if (editingDraftId) {
        await api.editPost(editingDraftId, { content: html, image: uploadedImages[0] || undefined, status: "published" });
      } else {
        await api.createPost({
          userId: currentUserId,
          type: "post",
          content: html,
          description: location || undefined,
          image: uploadedImages[0] || undefined,
          tags: extractHashtags(html),
          contentScope,
        });
      }
      window.dispatchEvent(new Event("albiz-post-created"));
      onClose();
    } catch {
      onClose();
    } finally {
      setPosting(false);
    }
  };

  const handleSaveDraft = async () => {
    const text = getPlainText();
    const html = getHtml();
    if (!text && !uploadedImages.length) { onClose(); return; }
    try {
      if (editingDraftId) {
        await api.editPost(editingDraftId, { content: html, image: uploadedImages[0] || undefined });
      } else {
        await api.createPost({
          userId: currentUserId,
          type: "post",
          content: html,
          description: location || undefined,
          image: uploadedImages[0] || undefined,
          tags: [],
          status: "draft",
          contentScope,
        });
      }
    } catch { }
    onClose();
  };

  const [editingDraftId, setEditingDraftId] = useState<number | null>(null);

  const loadDrafts = async () => {
    setLoadingDrafts(true);
    try {
      const res = await fetch(`/api/posts?status=drafts&userId=${currentUserId}`);
      if (res.ok) setDrafts(await res.json());
    } catch { }
    setLoadingDrafts(false);
  };

  const toggleDrafts = () => {
    if (!showDrafts) loadDrafts();
    setShowDrafts(!showDrafts);
  };

  const loadDraft = (draft: any) => {
    setPostContent(draft.content || "");
    if (editorRef.current) editorRef.current.innerHTML = draft.content || "";
    if (draft.image) setUploadedImages([draft.image]);
    else setUploadedImages([]);
    setEditingDraftId(draft.id);
    setShowDrafts(false);
  };

  const deleteDraft = async (draftId: number) => {
    await api.deletePost(draftId).catch(() => { });
    setDrafts(prev => prev.filter(d => d.id !== draftId));
  };

  useEffect(() => { document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = "unset"; }; }, []);

  if (cropSrc) {
    const CROP_ASPECTS = [
      { label: "1:1", value: 1 },
      { label: "4:5", value: 0.8 },
      { label: "16:9", value: 16 / 9 },
    ] as const;

    return (
      <div className="fixed inset-0 z-[300] flex items-center justify-center p-4 bg-black/75">
        <div className="w-full max-w-xl bg-background rounded-2xl overflow-hidden shadow-2xl">
          {/* Crop area */}
          <div className="relative w-full bg-surface-raised" style={{ height: 420 }}>
            <div
              className="absolute inset-0"
              style={{
                backgroundImage: `url(${cropSrc})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                filter: "blur(20px)",
                transform: "scale(1.1)",
                opacity: 0.15,
              }}
            />
            <Cropper
              image={cropSrc}
              crop={cropPos}
              zoom={cropZoom}
              aspect={cropAspect}
              onCropChange={setCropPos}
              onZoomChange={setCropZoom}
              onCropComplete={(_, px) => setCropPixelArea(px)}
              showGrid={false}
              style={{
                containerStyle: { background: "transparent" },
                cropAreaStyle: { border: "2px solid #F44444", boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)" },
              }}
            />
          </div>

          {/* Controls */}
          <div className="px-5 pt-4 pb-5 border-t border-subtle">
            <div className="flex items-center justify-center gap-2 mb-4">
              {CROP_ASPECTS.map(opt => (
                <button
                  key={opt.label}
                  onClick={() => { setCropAspect(opt.value); setCropPos({ x: 0, y: 0 }); setCropZoom(1); }}
                  className={`px-5 py-1.5 rounded-full text-sm font-medium transition-colors ${Math.abs(cropAspect - opt.value) < 0.01 ? "bg-accent-strong text-white" : "bg-card text-muted hover:bg-card-hover"}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between">
              <button onClick={handleCropCancel} className="px-4 py-2 rounded-xl text-sm text-muted hover:text-foreground transition-colors">Cancel</button>
              <button
                onClick={handleCropConfirm}
                disabled={!cropPixelArea || cropProcessing}
                className="px-6 py-2 rounded-full bg-accent-strong text-white text-sm font-semibold disabled:opacity-40 flex items-center gap-2 hover:bg-accent-strong-hover transition-colors"
              >
                {cropProcessing && <Loader2 className="w-4 h-4 animate-spin" />}
                Choose
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-2 md:p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-background rounded-xl md:rounded-2xl shadow-2xl w-full max-w-xl max-h-[95vh] md:max-h-[90vh] overflow-y-auto animate-scale-in">
        <input ref={fileInputRef} type="file" accept="image/*,video/*" multiple onChange={handleFileSelect} className="hidden" />

        {/* Header */}
        <div className="flex items-center justify-between p-3 md:p-5 border-b border-subtle">
          <span className="text-lg md:text-xl font-semibold text-foreground">{editingDraftId ? "Edit Draft" : "Create Post"}</span>
          <button onClick={onClose} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors">
            <X className="w-5 h-5 text-muted" />
          </button>
        </div>

        {/* User Info + Drafts */}
        <div className="flex items-center justify-between px-3 md:px-5 py-3 md:py-4">
          <div className="flex items-center gap-2 md:gap-3">
            <div className="w-10 h-10 md:w-12 md:h-12 rounded-full overflow-hidden ring-2 ring-accent ring-offset-2 ring-offset-background">
              <Avatar src={userProfile?.avatar} name={userProfile?.name} size={48} className="!w-full !h-full" />
            </div>
            <span className="font-semibold text-sm md:text-base text-foreground">{userProfile?.name || "You"}</span>
          </div>
          <button onClick={toggleDrafts} className="text-accent font-medium text-xs md:text-sm hover:underline flex items-center gap-1">
            <FileText className="w-3.5 h-3.5" />
            Drafts
          </button>
        </div>

        {/* Drafts Panel */}
        {showDrafts && (
          <div className="px-3 md:px-5 pb-3">
            <div className="rounded-xl border border-border overflow-hidden">
              {loadingDrafts ? (
                <div className="py-6 flex items-center justify-center"><Loader2 className="w-4 h-4 animate-spin text-muted" /></div>
              ) : drafts.length > 0 ? (
                <div className="divide-y divide-subtle max-h-[200px] overflow-y-auto">
                  {drafts.map(d => (
                    <div key={d.id} className="flex items-center gap-2 px-3 py-2.5 hover:bg-surface-raised transition-colors group">
                      <button onClick={() => loadDraft(d)} className="flex-1 min-w-0 text-left">
                        <p className="text-xs text-foreground truncate">{d.content || d.title || "Untitled draft"}</p>
                        <p className="text-[10px] text-muted mt-0.5">{d.date}</p>
                      </button>
                      <div className="flex items-center gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => loadDraft(d)} className="p-1 hover:bg-border rounded transition-colors" title="Edit">
                          <Pencil className="w-3 h-3 text-muted-strong" />
                        </button>
                        <button onClick={() => deleteDraft(d.id)} className="p-1 hover:bg-[#FFE5E5] rounded transition-colors" title="Delete">
                          <Trash2 className="w-3 h-3 text-accent" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted text-center py-4">No drafts saved yet</p>
              )}
            </div>
          </div>
        )}

        {/* Formatting Toolbar */}
        <div className="px-3 md:px-5 pb-2">
          <div className="flex items-center gap-0.5 md:gap-1">
            <button onMouseDown={e => e.preventDefault()} onClick={() => execFormat("bold")} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Bold">
              <Bold className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button onMouseDown={e => e.preventDefault()} onClick={() => execFormat("italic")} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Italic">
              <Italic className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button onMouseDown={e => e.preventDefault()} onClick={() => setShowLinkInput(!showLinkInput)} className={`p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors ${showLinkInput ? "text-accent bg-card" : "text-muted-strong"}`} title="Link">
              <LinkIcon className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button onMouseDown={e => e.preventDefault()} onClick={() => execFormat("insertUnorderedList")} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Bullet List">
              <List className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button onMouseDown={e => e.preventDefault()} onClick={() => execFormat("insertOrderedList")} className="p-1.5 md:p-2 hover:bg-card rounded-lg transition-colors text-muted-strong" title="Numbered List">
              <ListOrdered className="w-4 h-4 md:w-5 md:h-5" />
            </button>
          </div>
          {showLinkInput && (
            <div className="flex items-center gap-2 mt-2">
              <input
                type="url"
                value={linkUrl}
                onChange={e => setLinkUrl(e.target.value)}
                placeholder="https://example.com"
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-border bg-surface-raised outline-none focus:border-accent"
                autoFocus
                onKeyDown={e => { if (e.key === "Enter" && linkUrl.trim()) { execFormat("createLink", linkUrl.trim()); setLinkUrl(""); setShowLinkInput(false); } if (e.key === "Escape") { setShowLinkInput(false); setLinkUrl(""); } }}
              />
              <button onClick={() => { if (linkUrl.trim()) { execFormat("createLink", linkUrl.trim()); setLinkUrl(""); setShowLinkInput(false); } }} className="px-3 py-1.5 text-xs font-medium bg-accent-strong text-white rounded-lg hover:bg-accent-strong-hover">Add</button>
              <button onClick={() => { setShowLinkInput(false); setLinkUrl(""); }} className="px-2 py-1.5 text-xs text-muted hover:text-foreground">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Text Input */}
        <div className="px-3 md:px-5 pb-3 md:pb-4">
          <div className="bg-card rounded-xl p-3 md:p-4 min-h-[100px] md:min-h-[120px]">
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={handleEditorInput}
              onKeyDown={handleEditorKeyDown}
              onBlur={() => setTimeout(() => setHashtagQuery(null), 150)}
              data-placeholder="What's on your mind?"
              className="w-full bg-transparent text-body text-sm md:text-base outline-none min-h-[80px] md:min-h-[100px] empty:before:content-[attr(data-placeholder)] empty:before:text-muted empty:before:pointer-events-none [&_b]:font-bold [&_i]:italic [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
            />
          </div>
        </div>

        {/* Hashtag autocomplete — inline, no position math */}
        {hashtagQuery && (() => {
          const filtered = HASHTAG_SUGGESTIONS.filter(t =>
            t.startsWith(hashtagQuery.search.toLowerCase())
          );
          if (!filtered.length) return null;
          return (
            <div className="px-3 md:px-5 pb-2">
              <div
                className="bg-background rounded-xl border border-border shadow-[0_2px_12px_rgba(0,0,0,0.08)] overflow-hidden"
                onMouseDown={e => e.preventDefault()}
              >
                {filtered.slice(0, 6).map((tag, i) => (
                  <button
                    key={tag}
                    onClick={() => selectHashtag(tag)}
                    className={`w-full text-left px-3 py-2.5 text-sm transition-colors flex items-center gap-2.5 border-b border-card last:border-0 ${i === hashtagIndex ? "bg-surface-raised text-foreground" : "text-body hover:bg-surface-raised"}`}
                  >
                    <span className="text-accent font-semibold text-sm">#</span>
                    <span>{tag}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Image Upload Section */}
        <div className="px-3 md:px-5 pb-3 md:pb-4">
          <div className="flex gap-2 md:gap-3 flex-wrap">
            {uploadedImages.map((img, index) => (
              <div key={index} className="relative w-24 h-20 md:w-32 md:h-28 rounded-xl overflow-hidden">
                <Image src={img} alt={`Upload ${index + 1}`} width={128} height={112} className="object-cover w-full h-full" unoptimized />
                <button onClick={() => removeImage(index)} className="absolute top-1 right-1 md:top-2 md:right-2 w-5 h-5 md:w-6 md:h-6 bg-muted-strong hover:bg-muted rounded-full flex items-center justify-center transition-colors">
                  <X className="w-3 h-3 md:w-3.5 md:h-3.5 text-white" />
                </button>
              </div>
            ))}
            {uploading && (
              <div className="w-24 h-20 md:w-32 md:h-28 rounded-xl border-2 border-border flex items-center justify-center">
                <Loader2 className="w-5 h-5 text-muted animate-spin" />
              </div>
            )}
            {!uploading && uploadedImages.length < maxFiles && (
              <button onClick={() => fileInputRef.current?.click()} className="w-24 h-20 md:w-32 md:h-28 rounded-xl border-2 border-dashed border-border hover:border-border-strong transition-colors flex flex-col items-center justify-center gap-1 text-muted cursor-pointer">
                <ImagePlus className="w-4 h-4 md:w-5 md:h-5" />
                <span className="text-[10px] md:text-xs">{uploadedImages.length ? "Add More" : "Add Image"}</span>
              </button>
            )}
          </div>
          {uploadError
            ? <p className="text-[10px] md:text-xs text-accent mt-2">{uploadError}</p>
            : uploadedImages.length > 0
              ? <p className="text-[10px] md:text-xs text-muted mt-2">{uploadedImages.length}/{maxFiles} files added</p>
              : <p className="text-[10px] md:text-xs text-muted mt-1.5">Supports JPG, PNG and WebP up to 10 MB</p>
          }
        </div>

        {/* Action Icons */}
        <div className="px-3 md:px-5 pb-3 md:pb-4">
          <div className="flex items-center gap-1 md:gap-2">
            <button onClick={() => fileInputRef.current?.click()} className="p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors text-muted" title="Upload Image">
              <ImagePlus className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button onMouseDown={e => e.preventDefault()} onClick={() => setShowLocationInput(!showLocationInput)} className={`p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors ${location || showLocationInput ? "text-accent" : "text-muted"}`} title="Location">
              <MapPin className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                editorRef.current?.focus();
                insertTextAtCursor("#");
                // execCommand fires input async in some browsers; nudge the dropdown immediately
                setHashtagQuery({ search: "" });
                setHashtagIndex(0);
              }}
              className={`p-2 md:p-2.5 hover:bg-card rounded-lg transition-colors ${hashtagQuery !== null ? "text-accent" : "text-muted"}`}
              title="Hashtag"
            >
              <Hash className="w-4 h-4 md:w-5 md:h-5" />
            </button>
          </div>
          {/* Selected location chip */}
          {location && !showLocationInput && (
            <div className="flex items-center gap-1.5 mt-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/5 text-accent text-xs font-medium">
                <MapPin className="w-3 h-3" />
                {location}
                <button onClick={() => setLocation("")} className="ml-0.5 hover:text-accent-hover"><X className="w-3 h-3" /></button>
              </span>
            </div>
          )}
          {/* Location picker */}
          {showLocationInput && (
            <div className="mt-2 rounded-xl border border-border overflow-hidden">
              <div className="flex items-center gap-2 px-3 py-2 border-b border-subtle">
                <MapPin className="w-3.5 h-3.5 text-muted flex-shrink-0" />
                <input
                  value={locationSearch}
                  onChange={e => setLocationSearch(e.target.value)}
                  placeholder="Search location..."
                  className="flex-1 text-xs outline-none bg-transparent text-foreground placeholder:text-muted"
                  autoFocus
                  onKeyDown={e => {
                    if (e.key === "Enter" && locationSearch.trim()) { selectLocation(locationSearch.trim()); }
                    if (e.key === "Escape") { setShowLocationInput(false); setLocationSearch(""); }
                  }}
                />
                <button onClick={() => { setShowLocationInput(false); setLocationSearch(""); }} className="text-muted hover:text-muted-strong"><X className="w-3.5 h-3.5" /></button>
              </div>
              <div className="max-h-[140px] overflow-y-auto">
                {filteredLocations.map(loc => (
                  <button key={loc} onClick={() => selectLocation(loc)} className="w-full text-left px-3 py-2 text-xs text-body hover:bg-surface-raised transition-colors flex items-center gap-2">
                    <MapPin className="w-3 h-3 text-muted flex-shrink-0" />
                    {loc}
                  </button>
                ))}
                {locationSearch.trim() && !filteredLocations.includes(locationSearch.trim()) && (
                  <button onClick={() => selectLocation(locationSearch.trim())} className="w-full text-left px-3 py-2 text-xs text-accent hover:bg-surface-raised transition-colors flex items-center gap-2">
                    <MapPin className="w-3 h-3 flex-shrink-0" />
                    Use "{locationSearch.trim()}"
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 px-3 md:px-5 py-3 md:py-4 border-t border-subtle">
          <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap">
            <button onClick={() => setVisibility("public")} className={`px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium rounded-full transition-all ${visibility === "public" ? "bg-accent-strong text-white" : "bg-background text-muted-strong border border-border hover:bg-card"}`}>Public</button>
            <button onClick={() => setVisibility("circle")} className={`px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium rounded-full transition-all ${visibility === "circle" ? "bg-accent-strong text-white" : "bg-background text-muted-strong border border-border hover:bg-card"}`}>Circle only</button>
            {/* Distribution scope picker */}
            <div className="relative" ref={scopeMenuRef}>
              <button
                onClick={() => setShowScopeMenu(v => !v)}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-muted-strong border border-border rounded-full hover:bg-card transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-muted" />
                <span>{contentScope === "GLOBAL" ? "Everywhere" : contentScope === "REGIONAL" ? "My region" : "My country"}</span>
                <ChevronDown className="w-3 h-3 text-muted" />
              </button>
              {showScopeMenu && (
                <div className="absolute bottom-full mb-2 left-0 w-44 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-1 z-50">
                  {([
                    { value: "GLOBAL", label: "Everywhere", sub: "All countries" },
                    { value: "REGIONAL", label: "My region", sub: "Nearby countries" },
                    { value: "LOCAL", label: "My country", sub: "Your country only" },
                  ] as const).map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => { setContentScope(opt.value); setShowScopeMenu(false); }}
                      className={`w-full text-left px-3 py-2.5 hover:bg-card transition-colors ${contentScope === opt.value ? "text-foreground" : "text-muted-strong"}`}
                    >
                      <div className="text-xs font-medium">{opt.label}</div>
                      <div className="text-[11px] text-muted mt-0.5">{opt.sub}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
          <div className="flex items-center justify-center sm:justify-end gap-2 md:gap-3">
            <span className={`text-xs md:text-sm tabular-nums ${charCount > maxChars ? "text-accent font-medium" : charCount > maxChars * 0.9 ? "text-[#F59E0B]" : "text-muted"}`}>{charCount}/{maxChars}</span>
            <button onClick={handleSaveDraft} className="px-3 md:px-4 py-1.5 md:py-2 text-xs md:text-sm font-medium text-muted-strong border border-border rounded-full hover:bg-card transition-colors cursor-pointer">Save draft</button>
            <button onClick={handlePost} disabled={posting || charCount > maxChars} className="px-4 md:px-5 py-1.5 md:py-2 text-xs md:text-sm font-medium bg-accent-strong text-white rounded-full hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-1.5">
              {posting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Post
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function OverlayAdManager() {
  const { currentUserId } = useContext(AuthContext);
  const [ad, setAd] = useState<any>(null);
  const [visible, setVisible] = useState(false);
  const impressionFired = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem("overlay_ad_dismissed")) return;
    fetch("/api/ads/serve?zone_type=overlay")
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        const first = data?.ads?.[0];
        if (!first) return;
        setAd(first);
        timerRef.current = setTimeout(() => setVisible(true), 2500);
      })
      .catch(() => { });
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);

  useEffect(() => {
    if (!visible || !ad || impressionFired.current) return;
    impressionFired.current = true;
    fetch("/api/ads/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "IMPRESSION", placement: ad.placement, userId: currentUserId || null }),
    }).catch(() => { });
  }, [visible, ad, currentUserId]);

  const dismiss = () => {
    setVisible(false);
    if (typeof window !== "undefined") sessionStorage.setItem("overlay_ad_dismissed", "1");
  };

  const handleCta = () => {
    fetch("/api/ads/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ campaignId: ad.campaignId, creativeId: ad.creativeId, type: "CLICK", placement: ad.placement, userId: currentUserId || null }),
    }).catch(() => { });
    if (ad.ctaUrl) window.open(ad.ctaUrl, "_blank", "noopener,noreferrer");
    dismiss();
  };

  if (!ad) return null;

  return (
    <AnimatePresence>
      {visible && (
        <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-[300] bg-black/55 backdrop-blur-sm"
            onClick={dismiss}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 300, damping: 28, duration: 0.15 }}
            className="fixed inset-0 z-[301] flex items-center justify-center p-4 pointer-events-none"
          >
            <div className="relative bg-background rounded-2xl overflow-hidden shadow-2xl w-full max-w-[340px] pointer-events-auto">
              <button
                onClick={dismiss}
                className="absolute top-3 right-3 z-10 w-7 h-7 rounded-full bg-black/40 hover:bg-black/60 transition-colors flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5 text-white" />
              </button>
              <div className="absolute top-3 left-3 z-10 px-2 py-0.5 rounded-full bg-black/35 backdrop-blur-sm">
                <span className="text-[10px] text-white/80 font-medium tracking-wide">Sponsored</span>
              </div>

              {ad.image ? (
                <div className="relative h-44">
                  <Image src={ad.image} alt={ad.title} fill sizes="(max-width: 768px) 100vw, 600px" className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/50 to-transparent" />
                </div>
              ) : (
                <div className="h-20 bg-card" />
              )}

              <div className="p-4">
                <div className="flex items-center gap-2 mb-2">
                  {ad.sponsor?.logo ? (
                    <Image src={ad.sponsor.logo} alt={ad.sponsor.name} width={18} height={18} className="rounded-full object-cover flex-shrink-0" />
                  ) : (
                    <div className="w-[18px] h-[18px] rounded-full bg-subtle flex items-center justify-center text-[11px] font-bold text-muted flex-shrink-0">
                      {(ad.sponsor?.name || "A").charAt(0)}
                    </div>
                  )}
                  <span className="text-xs text-muted truncate">{ad.sponsor?.name}</span>
                </div>
                <p className="text-sm font-semibold text-foreground leading-tight mb-1.5">{ad.title}</p>
                {ad.description && <p className="text-xs text-muted mb-3 line-clamp-2 leading-relaxed">{ad.description}</p>}
                <button
                  onClick={handleCta}
                  className="w-full py-2.5 rounded-full bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer"
                >
                  {ad.ctaText || "Learn More"}
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

function AuthSyncWrapper({ children, onInit }: { children: React.ReactNode, onInit?: () => void }) {
  const { data: session, status } = useSession();
  const { signIn, signOut } = useContext(AuthContext);

  useEffect(() => {
    if (status === "authenticated" && session?.user) {
      const u = session.user as any;

      if (u.role && u.id) {
        const profile: UserProfile = {
          name: u.name || "",
          avatar: u.avatar || u.image || "",
          title: u.title || "",
          handle: (u.handle || "").trim(),
          verified: u.verified || false,
          isPremium: u.isPremium || false,
          email: u.email || "",
          circleWelcomeSeen: u.circleWelcomeSeen ?? true,
        };
        signIn(u.role, u.id, u.canPost, profile);
      }
    } else if (status === "unauthenticated") {

      signOut({ skipNextAuth: true });
    }

    if (status !== "loading") {
      onInit?.();
    }
     
  }, [status, session]);

  // UX-20, gate 2 of 3 removed. This returned a full-screen pulsing logo for
  // the entire session round trip, on every route in the group, and did so
  // during SSR too. With SessionProvider hydrated from the server
  // (app/providers.tsx) `status` is already resolved on the first render, so
  // this branch had nothing left to wait for. If a later client-side refetch
  // does report "loading", the right behaviour is to keep showing the content
  // we already have rather than blank the app.
  return <>{children}</>;
}

function PushNotificationsSetup() {
  const { isSignedIn, currentUserId } = useContext(AuthContext);
  usePushNotifications(isSignedIn && currentUserId > 0, currentUserId);
  return null;
}

// Holds everything the member shell has always done. Split out from the
// default export below only so RealtimeProvider can wrap it: a component
// can't consume a context it renders itself, so the single shared WebSocket
// connection (docs/websocket-architecture-comparison.md §12 Phase 5) has to
// be owned one level up, with this as its child.
function MainLayoutContent({ children }: { children: React.ReactNode }) {
  // UX-20: MainLayout no longer renders its own SessionProvider (the root
  // layout's provider already covers every route, and it is hydrated with a
  // server-resolved session). Being a child of that provider means the session
  // is readable here on the very first render, so the auth state below is
  // *seeded* from it rather than left false until an effect runs. That is what
  // removes the flash: without this seeding, dropping the loading gate would
  // paint one frame of signed-out chrome to a signed-in user.
  // AuthSyncWrapper still owns reacting to later session changes.
  const { data: initialSession } = useSession();
  const seedUser = initialSession?.user as any;

  const [isSignedIn, setIsSignedIn] = useState(!!seedUser?.id);
  const [userRole, setUserRole] = useState<UserRoleType>(seedUser?.role ?? null);
  const [currentUserId, setCurrentUserId] = useState<number>(seedUser?.id ?? 0);
  const [canPost, setCanPost] = useState(
    seedUser?.role === "CIRCLE" || seedUser?.role === "ADMIN" ? true : !!seedUser?.canPost
  );
  const [userProfile, setUserProfile] = useState<UserProfile>(
    seedUser?.id
      ? {
        name: seedUser.name || "",
        avatar: seedUser.avatar || seedUser.image || "",
        title: seedUser.title || "",
        handle: (seedUser.handle || "").trim(),
        verified: seedUser.verified || false,
        isPremium: seedUser.isPremium || false,
        email: seedUser.email || "",
        circleWelcomeSeen: seedUser.circleWelcomeSeen ?? true,
      }
      : null
  );
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [authModal, setAuthModal] = useState<{ mode: "signin" | "signup"; context?: InteractionContext; socialTwoFactor?: SocialTwoFactor } | null>(null);
  const [showOnboard, setShowOnboard] = useState(false);

  // Show onboarding only once per user — guard against re-shows
  useEffect(() => {
    if (showOnboard && currentUserId > 0 && localStorage.getItem(`albiz_onboarded_${currentUserId}`)) {
      setShowOnboard(false);
    }
  }, [showOnboard, currentUserId]);

  // UX-37: interest collection used to hang off the email-verification path
  // only — a `verified=true` parameter, a `fromEmailVerification` session flag,
  // or a check inside the sign-in handlers. A user returning on a new device,
  // or any flow that missed those triggers, never saw it, and the feed then
  // treats every topic as selected, so the ranked feed gets no signal at all.
  // This asks the same question once per account, on the first authenticated
  // session where interests are empty, regardless of how the user got here.
  const onboardCheckedFor = useRef(0);
  useEffect(() => {
    if (!isSignedIn || currentUserId <= 0) return;
    if (onboardCheckedFor.current === currentUserId) return;
    onboardCheckedFor.current = currentUserId;

    // Same per-user guard the modal writes on close, so dismissing it sticks.
    if (localStorage.getItem(`albiz_onboarded_${currentUserId}`)) return;

    let cancelled = false;
    fetch(`/api/interests?userId=${currentUserId}`)
      .then(res => res.json())
      .then(data => {
        if (cancelled) return;
        const interests = Array.isArray(data) ? data : data?.interests;
        if (!interests || interests.length === 0) setShowOnboard(true);
      })
      .catch(() => { });
    return () => { cancelled = true; };
  }, [isSignedIn, currentUserId]);
  const [following, setFollowing] = useState<Set<number>>(new Set());
  const [followingLoaded, setFollowingLoaded] = useState(false);
  // Mirror of `following` for toggleFollow (UX-38): it needs the current value
  // to build an optimistic update and a rollback without reading state inside
  // an updater.
  const followingRef = useRef<Set<number>>(new Set());
  useEffect(() => { followingRef.current = following; }, [following]);
  const [isMobile, setIsMobile] = useState(false);
  const [hasClosedAuthModal, setHasClosedAuthModal] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const touchStartX = useRef(0);
  const router = useRouter();
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    // UX-31: the edge-swipe used to be Circle-only, leaving NORMAL users with
    // the logo as their single way into the drawer. Anonymous visitors are
    // still excluded — their drawer holds no navigation, only sign-in.
    if (isSignedIn && touchStartX.current < 20 && e.touches[0].clientX - touchStartX.current > 50) {
      setIsMobileDrawerOpen(true);
    }
  };

  // Check for verified=true URL parameter to trigger onboarding
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const verified = urlParams.get('verified');

      if (verified === 'true') {
        // Store verification state in sessionStorage
        sessionStorage.setItem('fromEmailVerification', 'true');
        // Clean up URL
        window.history.replaceState({}, '', window.location.pathname);

        if (isSignedIn && currentUserId > 0) {
          // UX-37: the interest check moved to the single trigger above, which
          // covers this path and every other way a user arrives signed in.
          sessionStorage.removeItem('fromEmailVerification');
        } else {
          // User not signed in, show sign-in modal
          setAuthModal({ mode: "signin" });
        }
      }
    }
  }, [isSignedIn, currentUserId]);

  // Initialize native app (Capacitor)
  useEffect(() => {
    if (isNative) {
      initNativeApp();
      document.documentElement.classList.add('native-app');
    }
  }, []);

  // Mobile detection with debounced resize
  useEffect(() => {
    let resizeTimer: ReturnType<typeof setTimeout>;

    const checkMobile = () => {
      // Use 1024px threshold so tablets (e.g. 800px wide) always get mobile nav
      const isNative = typeof (window as any).Capacitor !== 'undefined' && (window as any).Capacitor.isNativePlatform?.();
      setIsMobile(isNative || window.innerWidth < 1024);
    };

    const debouncedCheckMobile = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(checkMobile, 100);
    };

    checkMobile();
    window.addEventListener('resize', debouncedCheckMobile);

    return () => {
      window.removeEventListener('resize', debouncedCheckMobile);
      clearTimeout(resizeTimer);
    };
  }, []);

  // Load follows from DB on mount
  useEffect(() => {
    if (isSignedIn && currentUserId > 0) {
      api.getFollowing(currentUserId).then(ids => { setFollowing(new Set(ids)); setFollowingLoaded(true); }).catch(() => { });
    }
  }, []);

  // Poll unread notification count every 30s
  const fetchNotifCount = useCallback(() => {
    if (!isSignedIn || !currentUserId) return;
    fetch(`/api/notifications?count=unread`)
      .then(r => r.json())
      .then((data: any) => {
        if (typeof data?.unread === "number") setUnreadNotifCount(data.unread);
      })
      .catch(() => { });
  }, [isSignedIn, currentUserId]);

  // Initial load only — the connection-aware recovery interval (after
  // useRealtimeEvents below, where isConnected is available) handles
  // everything else.
  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    fetchNotifCount();
  }, [fetchNotifCount, isSignedIn, currentUserId]);

  // Realtime nudge (docs/websocket-architecture-comparison.md §12 Phase 4):
  // re-fetch the unread count immediately on a notification:new poke instead
  // of waiting for the next 30s tick. The poll above is unchanged and stays
  // the only source of truth; this is purely a latency optimization, and a
  // no-op entirely unless NEXT_PUBLIC_REALTIME_ENABLED is "true".
  const fetchNotifCountRef = useRef(fetchNotifCount);
  fetchNotifCountRef.current = fetchNotifCount;
  const notifPollDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { isConnected: isRealtimeConnected } = useRealtimeEvents(useCallback((event: string) => {
    // "notification:read" keeps this user's other open tabs/devices in sync
    // when one of them marks notifications read; "connected" catches up
    // immediately after a (re)connect instead of waiting for the next poll.
    if (event !== "notification:new" && event !== "notification:read" && event !== "connected") return;
    if (notifPollDebounceRef.current) clearTimeout(notifPollDebounceRef.current);
    notifPollDebounceRef.current = setTimeout(() => fetchNotifCountRef.current(), 150);
  }, []));

  // Connection-aware polling: a 15s controlled-recovery net while
  // disconnected (including the whole time the feature flag is off,
  // preserving today's behavior exactly), or a deliberately slow 120s
  // reconciliation tier while connected — see the matching comment in
  // useChat.ts for why that tier exists (a single lost poke frame that
  // doesn't close the socket) and why re-running this fetch on top of a
  // realtime-triggered one is always safe: it just re-counts unread from
  // scratch, so an extra call changes nothing if nothing was missed.
  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    const intervalMs = isRealtimeConnected ? 120_000 : 15_000;
    return startVisiblePolling(() => fetchNotifCountRef.current(), intervalMs);
  }, [isSignedIn, currentUserId, isRealtimeConnected]);

  // Global unread-messages count, mirroring the notification-count block
  // above. Needed because useChat()'s per-conversation unreadCount only
  // exists while /messages is mounted — anywhere else in the app (e.g. the
  // Notifications screen), there was previously no signal at all that a new
  // message had arrived, so the Messages nav icon never showed anything was
  // unread until you happened to open it.
  const fetchMessagesUnreadCount = useCallback(() => {
    if (!isSignedIn || !currentUserId) return;
    fetch(`/api/conversations/unread-count`)
      .then(r => r.json())
      .then((data: any) => {
        if (typeof data?.count === "number") setUnreadMessagesCount(data.count);
      })
      .catch(() => { });
  }, [isSignedIn, currentUserId]);

  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    fetchMessagesUnreadCount();
  }, [fetchMessagesUnreadCount, isSignedIn, currentUserId]);

  const fetchMessagesCountRef = useRef(fetchMessagesUnreadCount);
  fetchMessagesCountRef.current = fetchMessagesUnreadCount;
  const messagesPollDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useRealtimeEvents(useCallback((event: string) => {
    // "message:read" keeps this user's other open tabs/devices in sync when
    // one of them reads a conversation; "connected" catches up immediately
    // after a (re)connect, same as the notification block above.
    if (event !== "message:new" && event !== "message:read" && event !== "connected") return;
    if (messagesPollDebounceRef.current) clearTimeout(messagesPollDebounceRef.current);
    messagesPollDebounceRef.current = setTimeout(() => fetchMessagesCountRef.current(), 150);
  }, []));

  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    const intervalMs = isRealtimeConnected ? 120_000 : 15_000;
    return startVisiblePolling(() => fetchMessagesCountRef.current(), intervalMs);
  }, [isSignedIn, currentUserId, isRealtimeConnected]);

  // Ping presence on load and every 5 minutes so lastSeenAt stays current for DAU/MAU
  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    const ping = () => {
      fetch("/api/users/presence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId }),
      }).catch(() => {});
    };
    ping();
    const id = setInterval(ping, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [isSignedIn, currentUserId]);

  // NOTE (UI/UX audit UX-17): an effect used to open the sign-in modal
  // automatically, 500ms after load, for every anonymous visitor under 1024px.
  // It covered the content before it had been seen — including for anyone
  // arriving from a shared article link — and because the "already dismissed"
  // flag lives in component state, it came back on every reload.
  //
  // Auth is still reachable from the mobile drawer, the bottom-nav avatar and
  // the header Sign in control, and `requireGuestAuth` still prompts on follow,
  // like, save, comment and message. Those are intent-driven; this was not.
  // Please do not reintroduce an unprompted modal here.

  // Reset the flag when user signs in
  useEffect(() => {
    if (isSignedIn) {
      setHasClosedAuthModal(false);

      // UX-37: onboarding is triggered by the interests check above, not by
      // the verification flag — this just clears the flag.
      sessionStorage.removeItem('fromEmailVerification');
    }
  }, [isSignedIn, currentUserId]);


  // Visit beacon — fires once per page load
  useEffect(() => {
    fetch("/api/analytics/visit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ page: window.location.pathname, referrer: document.referrer || null }),
    }).catch(() => { });
  }, []);
  const [hasActiveStory, setHasActiveStory] = useState(false);
  const [showStoryViewer, setShowStoryViewer] = useState(false);
  const [storyViewingUserId, setStoryViewingUserId] = useState<number | null>(null);
  const [showStoryCreator, setShowStoryCreator] = useState(false);
  const [storyCreatorKey, setStoryCreatorKey] = useState(0);
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [showCreateArticle, setShowCreateArticle] = useState(false);
  const [editArticleId, setEditArticleId] = useState<number | null>(null);
  const [showCreateContent, setShowCreateContent] = useState(false);
  const [adStory, setAdStory] = useState<any | null>(null);
  const [articleRefreshKey, setArticleRefreshKey] = useState(0);
  const triggerArticleRefresh = useCallback(() => setArticleRefreshKey(k => k + 1), []);

  // Sync hasActiveStory with real DB stories
  useEffect(() => {
    if (!isSignedIn || !currentUserId) return;
    api.getStories(currentUserId).then((data: any) => {
      const count = (data.storyUsers || []).reduce((sum: number, su: any) => sum + su.stories.length, 0);
      setHasActiveStory(count > 0);
    }).catch(() => { });
  }, [currentUserId, isSignedIn, showStoryCreator, showStoryViewer]);

  // UX-38: this used to fire the request from inside the setFollowing updater
  // and swallow every failure, so a rate-limited or failed follow left the UI
  // claiming success. The request now runs outside the updater (React may
  // invoke an updater twice), and a failure restores the previous state and
  // says so.
  const toggleFollow = useCallback((rawUserId: number | string) => {
    const userId = Number(rawUserId);
    if (!Number.isFinite(userId) || userId <= 0) return;

    const wasFollowing = followingRef.current.has(userId);
    const optimistic = new Set(followingRef.current);
    if (wasFollowing) optimistic.delete(userId);
    else optimistic.add(userId);

    // Keep the ref in step immediately so rapid taps read the pending state.
    followingRef.current = optimistic;
    setFollowing(optimistic);

    const request = wasFollowing
      ? api.unfollow(currentUserId, userId)
      : api.follow(currentUserId, userId);

    request.catch((error: Error & { status?: number }) => {
      setFollowing(prev => {
        const reverted = new Set(prev);
        if (wasFollowing) reverted.add(userId);
        else reverted.delete(userId);
        followingRef.current = reverted;
        return reverted;
      });
      // The follow route answers 429 with its own reason when the rate limiter
      // or abuse detection trips — worth repeating verbatim.
      showToast(
        error?.status === 429 && error.message
          ? error.message
          : wasFollowing
            ? "Could not unfollow. Check your connection and try again."
            : "Could not follow. Check your connection and try again."
      );
    });
  }, [currentUserId]);

  const authValue = useMemo(() => ({
    isSignedIn,
    userRole,
    currentUserId,
    canPost,
    unreadNotifCount,
    unreadMessagesCount,
    signOut: async (options?: { callbackUrl?: string, skipNextAuth?: boolean }) => {
      setIsSignedIn(false);
      setUserRole(null);
      setCurrentUserId(0);
      setCanPost(false);
      setUserProfile(null);
      setFollowing(new Set());
      setFollowingLoaded(false);
      if (!options?.skipNextAuth) {
        await unregisterPushDevice(); // stop this browser getting the account's pushes
        try {
          const { getFirebaseAuth } = await import("@/lib/firebase-client");
          await getFirebaseAuth().signOut();
        } catch (err) {
          console.warn("[Auth] Firebase signout failed:", err);
        }
        await nextAuthSignOut({ redirect: true, callbackUrl: options?.callbackUrl || "/" });
      }
    },
    signIn: (role: UserRoleType = "CIRCLE", userId: number = 1, userCanPost = true, profile: UserProfile = null) => {
      setIsSignedIn(true); setUserRole(role); setCurrentUserId(userId);
      setCanPost(role === "CIRCLE" || role === "ADMIN" ? true : userCanPost);
      if (profile) setUserProfile(profile);
      setFollowingLoaded(false);
      api.getFollowing(userId).then(ids => { setFollowing(new Set(ids)); setFollowingLoaded(true); }).catch(() => setFollowing(new Set()));
    },
    userProfile,
    openAuthModal: (mode: "signin" | "signup", context?: InteractionContext) => {
      setAuthModal({ mode, context });
      setHasClosedAuthModal(false);
    },
    requireGuestAuth: (context: InteractionContext, callback: () => void) => {
      if (!isSignedIn) {
        setAuthModal({ mode: "signup", context });
        setHasClosedAuthModal(false);
        return;
      }
      callback();
    },
    updateUserProfile: (profile: UserProfile) => {
      setUserProfile(profile);
    },
  }), [isSignedIn, userRole, currentUserId, canPost, unreadNotifCount, unreadMessagesCount, userProfile]);

  const mobileValue = useMemo(() => ({ isMobile }), [isMobile]);

  const pathname = usePathname();
  const isMessages = pathname === "/messages";
  // UX-20: seeded from the server's Host-header decision so the first client
  // render agrees with the server HTML — no hydration mismatch, and no gate.
  // domainChecked starts true because there is nothing left to wait for; it is
  // kept only because the loader-fade effect below still reads it.
  const { isCustomDomain: serverIsCustomDomain } = useContext(HostContext);
  const [domainChecked, setDomainChecked] = useState(true);
  const [isCustomDomain, setIsCustomDomain] = useState(serverIsCustomDomain);
  const [domainLoaderVisible, setDomainLoaderVisible] = useState(serverIsCustomDomain);
  const [showCircleUpgrade, setShowCircleUpgrade] = useState(false);
  const [showCircleUpgradeSuccess, setShowCircleUpgradeSuccess] = useState(false);
  const [circleUpgradeLoading, setCircleUpgradeLoading] = useState(false);

  useEffect(() => {
    const handleUpgrade = () => setShowCircleUpgrade(true);
    window.addEventListener("albiz-circle-upgrade", handleUpgrade);
    return () => window.removeEventListener("albiz-circle-upgrade", handleUpgrade);
  }, []);

  // UX-20: the host decision now arrives from the server (see
  // resolveIsCustomDomain in app/layout.tsx), so this no longer has to run
  // before anything can render. What remains client-side is only what the
  // server cannot know: the ?_customDomain=1 override, whether we are inside
  // the Capacitor shell, and the signed-in exemption.
  useEffect(() => {
    const isCustomDomainParam = new URLSearchParams(window.location.search).get("_customDomain") === "1";
    const isNativeApp = typeof (window as any).Capacitor !== "undefined";
    const isCustom = (serverIsCustomDomain && !isNativeApp) || isCustomDomainParam;
    setIsCustomDomain(isSignedIn ? false : isCustom);
    setDomainChecked(true);
    if (!isCustom || isSignedIn) setDomainLoaderVisible(false);
  }, [isSignedIn, serverIsCustomDomain]);

  // Fade out the loader once the profile content has had time to render
  useEffect(() => {
    if (!isCustomDomain || !domainChecked) return;
    const timer = setTimeout(() => setDomainLoaderVisible(false), 1200);
    return () => clearTimeout(timer);
  }, [isCustomDomain, domainChecked]);

  // Listen for user profile updates from settings page
  useEffect(() => {
    const handleUserUpdate = (event: CustomEvent) => {
      const { field, value } = event.detail;
      if (userProfile && (field === "name" || field === "handle")) {
        setUserProfile({ ...userProfile, [field]: value });
      }
    };

    const handleInterestsUpdated = () => {
      if (currentUserId && currentUserId > 0) {
        api.getFollowing(currentUserId).then(ids => { setFollowing(new Set(ids)); setFollowingLoaded(true); }).catch(() => { });
      }
    };

    window.addEventListener("albiz-user-updated", handleUserUpdate as EventListener);
    window.addEventListener("albiz-interests-updated", handleInterestsUpdated as EventListener);
    return () => {
      window.removeEventListener("albiz-user-updated", handleUserUpdate as EventListener);
      window.removeEventListener("albiz-interests-updated", handleInterestsUpdated as EventListener);
    };
  }, [userProfile, currentUserId]);

  // Wrap setShowStoryCreator so opening it always increments the key (fresh state)
  const openStoryCreator = useCallback((open: boolean) => {
    if (open) setStoryCreatorKey(k => k + 1);
    setShowStoryCreator(open);
  }, []);

  const handleCircleUpgrade = async (formData: FormData) => {
    setCircleUpgradeLoading(true);
    try {
      if (!currentUserId) {
        throw new Error('You must be logged in to submit a Circle upgrade request.');
      }

      formData.append('userId', currentUserId.toString());

      const response = await fetch('/api/circle-upgrade', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        const error: any = new Error(result.message || 'Failed to submit upgrade request');
        if (result.fieldErrors) {
          error.fieldErrors = result.fieldErrors;
        }
        throw error;
      }

      setShowCircleUpgrade(false);
      setShowCircleUpgradeSuccess(true);
      window.dispatchEvent(new Event(CIRCLE_REQUESTED_EVENT));
    } catch (error) {
      console.error('Circle upgrade error:', error);
      throw error;
    } finally {
      setCircleUpgradeLoading(false);
    }
  };

  const storyValue = useMemo(() => ({ hasActiveStory, setHasActiveStory, showStoryViewer, setShowStoryViewer, storyViewingUserId, setStoryViewingUserId, showStoryCreator, setShowStoryCreator: openStoryCreator, showCreatePost, setShowCreatePost, showCreateArticle, setShowCreateArticle, editArticleId, setEditArticleId, showCreateContent, setShowCreateContent, adStory, setAdStory, articleRefreshKey, triggerArticleRefresh }), [hasActiveStory, showStoryViewer, storyViewingUserId, showStoryCreator, openStoryCreator, showCreatePost, showCreateArticle, editArticleId, showCreateContent, adStory, articleRefreshKey, triggerArticleRefresh]);
  const followingContextValue = useMemo(() => ({ following, followingLoaded, toggleFollow }), [following, followingLoaded, toggleFollow]);

  // Block all internal navigation on custom domain — only the profile page should be visible
  useEffect(() => {
    if (!isCustomDomain || isSignedIn) return;
    const handleClick = (e: MouseEvent) => {
      const anchor = (e.target as HTMLElement).closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href) return;
      if (href.startsWith("http://") || href.startsWith("https://")) return;
      if (href.startsWith("#")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("click", handleClick, true);
    return () => document.removeEventListener("click", handleClick, true);
  }, [isCustomDomain]);

  // UX-20, gate 1 of 3 removed. This used to return a full-screen pulsing logo
  // until a client effect had decided whether we were on a custom domain — and
  // because the condition was also false during SSR, the server emitted that
  // loader instead of the page for every member route. The decision now comes
  // from the request Host header (app/layout.tsx), so there is nothing to wait
  // for and the branch below can be taken on the first render, server included.

  if (isCustomDomain && !isSignedIn) {
    return (
      <>
        <AuthContext.Provider value={authValue}>
          <FollowingContext.Provider value={followingContextValue}>
            <MobileContext.Provider value={mobileValue}>
              <AuthSyncWrapper>
                <div className="h-screen bg-background overflow-y-auto relative">
                  {/* UX-20, gate 3 of 3 removed: children no longer wait on auth. */}
                  {children}
                  {/* Branded loading overlay */}
                  <div
                    className={`fixed inset-0 z-[100] bg-background flex flex-col items-center justify-center transition-opacity duration-500 ${domainLoaderVisible ? "opacity-100" : "opacity-0 pointer-events-none"
                      }`}
                  >
                    <div className="relative flex flex-col items-center gap-5">
                      <div className="relative">
                        <AlbizLogo size={52} />
                        <div
                          className="absolute inset-0 rounded-full"
                          style={{
                            animation: "domainLoaderPing 1.5s cubic-bezier(0.4, 0, 0.6, 1) infinite",
                          }}
                        >
                          <AlbizLogo size={52} />
                        </div>
                      </div>
                      <div className="flex gap-1">
                        {[0, 1, 2].map(i => (
                          <div
                            key={i}
                            className="w-1.5 h-1.5 rounded-full bg-accent"
                            style={{
                              animation: "domainLoaderDot 1s ease-in-out infinite",
                              animationDelay: `${i * 0.15}s`,
                            }}
                          />
                        ))}
                      </div>
                    </div>
                    <style>{`
                @keyframes domainLoaderPing {
                  0% { opacity: 0.6; transform: scale(1); }
                  50% { opacity: 0; transform: scale(1.6); }
                  100% { opacity: 0; transform: scale(1.6); }
                }
                @keyframes domainLoaderDot {
                  0%, 100% { opacity: 0.3; transform: scale(0.8); }
                  50% { opacity: 1; transform: scale(1); }
                }
              `}</style>
                  </div>
                </div>
              </AuthSyncWrapper>
            </MobileContext.Provider>
          </FollowingContext.Provider>
        </AuthContext.Provider>
      </>
    );
  }

  return (
    <>
      <AuthContext.Provider value={authValue}>
        <FollowingContext.Provider value={followingContextValue}>
          <MobileContext.Provider value={mobileValue}>
            <StoryContext.Provider value={storyValue}>
              <AuthSyncWrapper>
                <PushNotificationsSetup />
                <div
                  className={`fixed inset-0 bg-background flex flex-col overflow-hidden ${isMessages ? "" : "lg:px-8 xl:px-16"}`}
                  onTouchStart={handleTouchStart}
                  onTouchMove={handleTouchMove}
                >
                  <PushPromptBanner />
                  <ReportPostDialog />
                  <MobileHeader onOpenDrawer={() => setIsMobileDrawerOpen(true)} />
                  {/* UX-31: handle follows the same rule as the edge-swipe. */}
                  {isSignedIn && !isMobileDrawerOpen && (
                    <button
                      onClick={() => setIsMobileDrawerOpen(true)}
                      className="lg:hidden fixed left-0 top-1/2 -translate-y-1/2 z-[45] bg-background/90 backdrop-blur-md shadow-[4px_0_12px_rgba(0,0,0,0.1)] border border-subtle border-l-0 rounded-r-xl py-3 px-1.5 flex items-center justify-center active:scale-95 transition-transform"
                    >
                      <ChevronRight className="w-5 h-5 text-accent" />
                    </button>
                  )}
                  <div className={`mx-auto flex flex-col lg:flex-row flex-1 min-h-0 min-w-0 overflow-hidden w-full max-w-full ${isMessages ? "" : "max-w-[1280px]"}`}>
                    <LeftSidebar setShowCircleUpgrade={setShowCircleUpgrade} />
                    <SwipeablePageContainer isCircle={isCircle} isSignedIn={isSignedIn} profileHref={userProfile?.handle?.trim() ? `/${userProfile.handle.trim()}` : "/profile"}>
                      {children}
                    </SwipeablePageContainer>
                  </div>
                  <MobileBottomNav />
                  <MobileDrawer isOpen={isMobileDrawerOpen} onClose={() => setIsMobileDrawerOpen(false)} />
                  {authModal?.mode === "signin" && <SignInModal initialSocialTwoFactor={authModal.socialTwoFactor} onClose={() => { setAuthModal(null); setHasClosedAuthModal(true); }} onSwitch={() => setAuthModal({ mode: "signup", context: authModal.context })} onShowOnboard={() => setShowOnboard(true)} context={authModal.context} />}
                  {authModal?.mode === "signup" && <SignUpModal onTwoFactor={socialTwoFactor => setAuthModal({ mode: "signin", context: authModal.context, socialTwoFactor })} onClose={() => { setAuthModal(null); setHasClosedAuthModal(true); }} onSwitch={() => setAuthModal({ mode: "signin", context: authModal.context })} onShowOnboard={() => setShowOnboard(true)} context={authModal.context} />}
                  {showOnboard && <OnboardModal isOpen={showOnboard} onClose={() => { setShowOnboard(false); if (currentUserId > 0) localStorage.setItem(`albiz_onboarded_${currentUserId}`, '1'); }} />}
                  {showStoryViewer && <StoryViewer onClose={() => { setShowStoryViewer(false); setStoryViewingUserId(null); }} viewingUserId={storyViewingUserId} isAuthModalOpen={!!authModal} />}
                  {adStory && <AdStoryViewer ad={adStory} onClose={() => setAdStory(null)} />}
                  {showStoryCreator && <StoryCreator key={storyCreatorKey} onClose={() => setShowStoryCreator(false)} onPublish={() => { setHasActiveStory(true); }} />}
                  {showCreatePost && <CreatePostModal onClose={() => setShowCreatePost(false)} />}
                  <CreateContentModal isOpen={showCreateContent} onClose={() => setShowCreateContent(false)} />
                  {showCreateArticle && <ArticleCreator editArticleId={editArticleId} onClose={() => { setShowCreateArticle(false); setEditArticleId(null); }} />}
                  {showCircleUpgrade && <CircleUpgradeForm onSubmit={handleCircleUpgrade} loading={circleUpgradeLoading} onClose={() => setShowCircleUpgrade(false)} />}
                  <OverlayAdManager />

                  {/* Circle Upgrade Success Modal */}
                  {showCircleUpgradeSuccess && (
                    <div className="fixed inset-0 z-[100] flex items-center justify-center">
                      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setShowCircleUpgradeSuccess(false)} />
                      <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden animate-scale-in">
                        <div className="px-8 pt-8 pb-6 text-center">
                          <div className="w-16 h-16 bg-[#22c55e]/10 rounded-full flex items-center justify-center mx-auto mb-4">
                            <svg className="w-8 h-8 text-[#22c55e]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                            </svg>
                          </div>
                          <h2 className="text-xl font-bold text-foreground mb-2">Upgrade Request Submitted!</h2>
                          <p className="text-sm text-muted mb-6">
                            Your Circle upgrade request has been submitted successfully. You'll receive an email confirmation shortly.
                          </p>
                          <button
                            onClick={() => setShowCircleUpgradeSuccess(false)}
                            className="w-full py-2.5 rounded-xl bg-[#22c55e] text-white font-medium hover:bg-[#16a34a] transition-colors cursor-pointer"
                          >
                            Got it!
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <CircleWelcomeModal
                    isOpen={userRole === "CIRCLE" && userProfile?.circleWelcomeSeen === false}
                    onClose={() => {
                      if (userProfile) {
                        setUserProfile({ ...userProfile, circleWelcomeSeen: true });
                      }
                    }}
                  />
                </div>
              </AuthSyncWrapper>
            </StoryContext.Provider>
          </MobileContext.Provider>
        </FollowingContext.Provider>
      </AuthContext.Provider>
    </>
  );
}

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <RealtimeProvider>
      <MainLayoutContent>{children}</MainLayoutContent>
    </RealtimeProvider>
  );
}
