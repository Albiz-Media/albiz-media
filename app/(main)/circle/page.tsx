"use client";

import { ReportMenuItem } from "@/app/components/ReportPost";
import { useCircleRequest } from "@/app/components/UpgradeUnlessPending";
import Image from "next/image";
import Link from "next/link";
import { useState, useContext, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import { Search, X, Filter, Heart, MessageCircle, MoreVertical, EyeOff, ArrowRight, Users, Loader2, Eye, Share2 } from "lucide-react";
import { FollowingContext, AuthContext } from "@/app/lib/contexts";
import { isFollowingUser } from "@/lib/follow-state";
import { circleTabs } from "@/app/lib/data";
import { api } from "@/app/lib/api";
import { VerifiedBadge, AlbizLogo, RightSidebar, SaveBookmarkButton } from "@/app/lib/shared-components";
import { Share as CapacitorShare } from '@capacitor/share';
import PostComposer from "@/app/components/post-composer/PostComposer";
import { copyToClipboard, showToast } from "@/app/lib/capacitor";
import { sanitizeHtml } from "@/lib/html-sanitize";
import { PostMediaCarousel, CircleOnlyBadge } from "@/app/components/PostMediaCarousel";

// These tabs show the post feed — all others show ranked member lists
const FEED_TABS = new Set(["For You", "Following", "Trending"]);
const TAB_MODE: Record<string, "for-you" | "following" | "trending"> = {
  "For You": "for-you", "Following": "following", "Trending": "trending",
};

// ── Skeletons ──────────────────────────────────────────────────────────────────

function PostCardSkeleton() {
  return (
    <div className="rounded-xl border border-border p-4 animate-pulse">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-10 h-10 rounded-full bg-card-hover flex-shrink-0" />
        <div className="flex-1 space-y-1.5">
          <div className="h-3.5 w-32 bg-card-hover rounded" />
          <div className="h-3 w-24 bg-card-hover rounded" />
        </div>
        <div className="w-6 h-6 bg-card-hover rounded" />
      </div>
      <div className="space-y-2 mb-3">
        <div className="h-3.5 w-full bg-card-hover rounded" />
        <div className="h-3.5 w-[85%] bg-card-hover rounded" />
        <div className="h-3.5 w-[60%] bg-card-hover rounded" />
      </div>
      <div className="flex gap-4 pt-2 border-t border-subtle">
        <div className="h-3 w-10 bg-card-hover rounded" />
        <div className="h-3 w-10 bg-card-hover rounded" />
      </div>
    </div>
  );
}

function MemberRowSkeleton() {
  return (
    <div className="flex items-center gap-3 p-3 animate-pulse">
      <div className="w-11 h-11 rounded-full bg-card-hover flex-shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3.5 w-28 bg-card-hover rounded" />
        <div className="h-3 w-36 bg-card-hover rounded" />
      </div>
      <div className="h-7 w-14 bg-card-hover rounded-full" />
      <div className="h-7 w-16 bg-card-hover rounded-full" />
    </div>
  );
}

function CircleSkeleton({ isFeed }: { isFeed: boolean }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) =>
        isFeed ? <PostCardSkeleton key={i} /> : <MemberRowSkeleton key={i} />
      )}
    </div>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function RankBadge({ rank, showRank }: { rank?: number; showRank: boolean }) {
  if (!rank || !showRank || rank > 3) return null;
  return (
    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#FFF0F0] text-accent text-[10px] font-semibold flex-shrink-0">
      <AlbizLogo size={10} /> #{rank}
    </span>
  );
}

function MemberAvatar({ member, size = 40 }: { member: any; size?: number }) {
  if (member.avatar) {
    return (
      <div
        className="rounded-full overflow-hidden flex-shrink-0 ring-1 ring-border"
        style={{ width: size, height: size }}
      >
        <Image src={member.avatar} alt={member.name} width={size} height={size} className="object-cover w-full h-full" />
      </div>
    );
  }
  return (
    <div
      className="rounded-full flex items-center justify-center flex-shrink-0 text-white font-bold"
      style={{ width: size, height: size, backgroundColor: member.initialBg, fontSize: size * 0.4 }}
    >
      {member.initial}
    </div>
  );
}

function CirclePostCard({ item, onRemove, showRank }: { item: any; onRemove: (id: number) => void; showRank: boolean }) {
  const { requireGuestAuth } = useContext(AuthContext);
  const [liked, setLiked] = useState(item.liked ?? false);
  const [likeLoading, setLikeLoading] = useState(false);
  const [likeCount, setLikeCount] = useState(item.stats?.likes ?? "0");
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const member = item.member;

  const handleShare = async () => {
    const url = typeof window !== "undefined" ? `${window.location.origin}/?post=${item.id}` : "";
    try {
      const title = item.title || "Circle post";
      await CapacitorShare.share({ title, url });
      showToast("Post shared");
    } catch (e) {
      copyToClipboard(url).then((success) => {
        if (success) {
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }
      });
    }
  };

  useEffect(() => {
    if (!menuOpen) return;
    const close = () => setMenuOpen(false);
    setTimeout(() => document.addEventListener("click", close), 0);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  if (!member) return null;

  const handleLike = () => {
    requireGuestAuth("like", () => {
      if (likeLoading) return;
      setLikeLoading(true);
      const newLiked = !liked;
      setLiked(newLiked);
      api.likePost(item.id, newLiked ? "like" : "unlike")
        .then((res: any) => { if (res.likes) setLikeCount(res.likes); })
        // UX-38: roll back and say so rather than leaving a like that is not there.
        .catch(() => { setLiked(!newLiked); showToast("Could not update your like"); })
        .finally(() => setLikeLoading(false));
    });
  };

  const isArticle = item.type === "article";

  return (
    <div className="rounded-xl border border-border p-4 hover:border-border-strong transition-colors">
      <div className="flex items-start gap-3 mb-3">
        <MemberAvatar member={member} size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 flex-wrap">
              <Link href={`/${member.handle}`} className="font-medium text-sm text-foreground hover:underline">{member.name}</Link>
              {member.verified && <VerifiedBadge className="scale-90" />}
              <RankBadge rank={member.rank} showRank={showRank} />
              {item.visibility === "circle" && <CircleOnlyBadge />}
            </div>
            <div className="relative flex-shrink-0">
              <button onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }} className="p-1.5 hover:bg-card rounded-lg">
                <MoreVertical className="w-4 h-4 text-muted" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-9 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-1.5 z-20 min-w-[160px]" onClick={e => e.stopPropagation()}>
                  <button onClick={() => { setMenuOpen(false); onRemove(item.id); }} className="w-full text-left px-3.5 py-2.5 text-xs text-muted-strong hover:bg-surface-raised flex items-center gap-2.5">
                    <EyeOff className="w-3.5 h-3.5" /> Not interested
                  </button>
                  <ReportMenuItem postId={item.id} authorId={member.id} onSelect={() => setMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-xs text-muted-strong hover:bg-surface-raised flex items-center gap-2.5 transition-colors" />
                </div>
              )}
            </div>
          </div>
          <span className="text-xs text-muted">{member.title}</span>
          {item.reason && (
            <span className="text-[10px] text-muted block mt-0.5">{item.reason}</span>
          )}
        </div>
      </div>

      {isArticle && item.title && (
        <p className="font-semibold text-foreground mb-1 text-sm">{item.title}</p>
      )}
      {item.content && (
        <div
          className="text-[15px] text-body mb-3 line-clamp-4 [&_b]:font-bold [&_i]:italic [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
          dangerouslySetInnerHTML={{ __html: sanitizeHtml(item.content) }}
        />
      )}
      {Array.isArray(item.media) && item.media.length > 1 ? (
        <PostMediaCarousel media={item.media} sizes="(max-width: 640px) 100vw, 560px" />
      ) : item.image && (
        <div className="rounded-xl overflow-hidden mb-3 bg-card">
          <Image
            src={item.image}
            alt=""
            width={800}
            height={600}
            style={{ width: "100%", height: "auto" }}
            sizes="(max-width: 640px) 100vw, 560px"
          />
        </div>
      )}
      {item.tags?.length > 0 && (
        <div className="flex gap-1 flex-wrap mb-3">
          {item.tags.slice(0, 3).map((tag: string) => (
            <span key={tag} className="text-[10px] text-accent px-1.5 py-0.5 rounded-full bg-[#FFF0F0]">{tag}</span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between pt-2 border-t border-subtle">
        <div className="flex items-center gap-4 text-muted text-xs">
          <span className="flex items-center gap-1">
            <Eye className="w-3.5 h-3.5" />
            {item.stats?.views ?? "0"}
          </span>
          <button onClick={handleLike} disabled={likeLoading} className={`flex items-center gap-1 transition-colors ${liked ? "text-accent" : "hover:text-muted-strong"} ${likeLoading ? "opacity-70 cursor-not-allowed" : ""}`}>
            <Heart className={`w-3.5 h-3.5 ${liked ? "fill-accent" : ""}`} />
            {likeCount}
          </button>
          <span className="flex items-center gap-1">
            <MessageCircle className="w-3.5 h-3.5" />
            {item.stats?.comments ?? "0"}
          </span>
          <button onClick={handleShare} className="flex items-center gap-1 text-muted hover:text-muted-strong transition-colors" title={copied ? "Copied!" : "Share"}>
            <Share2 className="w-3.5 h-3.5" />
          </button>
        </div>
        <SaveBookmarkButton postId={item.id} />
      </div>
    </div>
  );
}

function CircleProfileRow({ member, showRank, pathname }: { member: any; showRank: boolean; pathname: string }) {
  const { following, followingLoaded, toggleFollow } = useContext(FollowingContext);
  const { requireGuestAuth } = useContext(AuthContext);
  const isFollowing = isFollowingUser({ following, followingLoaded, userId: member.id, listHint: member.isFollowing });

  const handleFollow = () => {
    requireGuestAuth("follow", () => toggleFollow(member.id));
  };

  return (
    <div className="flex items-center gap-3 p-3 rounded-xl hover:bg-surface-raised transition-colors">
      <MemberAvatar member={member} size={44} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1 flex-wrap">
          <span className="font-medium text-sm text-foreground truncate">{member.name}</span>
          {member.verified && <VerifiedBadge className="scale-90" />}
          <RankBadge rank={member.rank} showRank={showRank} />
        </div>
        <span className="text-xs text-muted block truncate">{member.title}</span>
        {member.reason ? (
          <span className="text-[10px] text-muted block mt-0.5 truncate">{member.reason}</span>
        ) : member.mutualFollows > 0 ? (
          <span className="text-[10px] text-muted flex items-center gap-1 mt-0.5">
            <Users className="w-2.5 h-2.5" />
            {member.mutualFollows} mutual {member.mutualFollows === 1 ? "follow" : "follows"}
          </span>
        ) : null}
      </div>
      <Link href={`/${member.handle}?from=${encodeURIComponent(pathname)}`} className="hidden sm:block px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-card flex-shrink-0">View</Link>
      <button onClick={handleFollow} className={`px-3 py-1.5 text-xs font-medium rounded-full transition-all flex-shrink-0 ${isFollowing ? "bg-card text-foreground border border-border" : "bg-accent-strong text-white hover:bg-accent-strong-hover"}`}>
        {isFollowing ? "Following" : "Follow"}
      </button>
    </div>
  );
}


function NormalUserBanner() {
  const request = useCircleRequest();
  if (request === "pending") {
    return (
      <div role="status" className="mb-4 rounded-xl border border-border px-4 py-3 bg-surface-raised">
        <p className="text-xs font-semibold text-foreground">Circle request under review</p>
        <p className="text-[11px] text-muted">We&apos;ll notify you once it has been reviewed</p>
      </div>
    );
  }
  return (
    <div className={`mb-4 rounded-xl border border-border px-4 py-3 flex items-center justify-between gap-3 bg-surface-raised ${request === "checking" ? "invisible" : ""}`}>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-foreground">Apply for Circle</p>
        <p className="text-[11px] text-muted truncate">Get verified and join the top business network</p>
      </div>
      <button onClick={() => window.dispatchEvent(new CustomEvent("albiz-circle-upgrade"))} className="flex items-center gap-1 text-xs text-accent font-medium whitespace-nowrap hover:underline flex-shrink-0">
        Learn more <ArrowRight className="w-3 h-3" />
      </button>
    </div>
  );
}

// ── Main page ──────────────────────────────────────────────────────────────────

export default function CirclePage() {
  const pathname = usePathname();
  const [activeTab, setActiveTab] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showFilter, setShowFilter] = useState(false);
  const [filterCategory, setFilterCategory] = useState("");
  const filterRef = useRef<HTMLDivElement>(null);

  const [showCreatePost, setShowCreatePost] = useState(false);

  const { following, followingLoaded } = useContext(FollowingContext);
  const { isSignedIn, userRole, userProfile } = useContext(AuthContext);
  const isCircle = userRole === "CIRCLE" || userRole === "ADMIN";
  const isNormal = userRole === "NORMAL" || userRole === "AUTHOR";

  // Server-ranked feed (For You / Following / Trending tabs)
  const [feedItems, setFeedItems] = useState<any[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState(false);
  const [feedCursor, setFeedCursor] = useState(0);
  const [feedHasMore, setFeedHasMore] = useState(true);
  const [removedIds, setRemovedIds] = useState<Set<number>>(new Set());
  const inFlight = useRef<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Member data (Explore / Founders / Companies tabs — global score)
  const [members, setMembers] = useState<any[]>([]);
  const [membersLoading, setMembersLoading] = useState(true);
  const [membersError, setMembersError] = useState(false);
  // Suggested tab — personalized, separate fetch with affinity + interest signals
  const [suggested, setSuggested] = useState<any[]>([]);
  const [suggestedLoading, setSuggestedLoading] = useState(false);
  const [suggestedError, setSuggestedError] = useState(false);
  const [suggestedLoaded, setSuggestedLoaded] = useState(false);

  const visibleTabs = circleTabs.filter(tab => isSignedIn || tab !== "Following");
  const tabName = visibleTabs[activeTab] ?? visibleTabs[0];
  const isFeedTab = FEED_TABS.has(tabName);
  const feedMode = TAB_MODE[tabName] ?? "for-you";

  // Rank badges only on Explore tab, only for top 3
  const showRank = tabName === "Explore";

  useEffect(() => { setActiveTab(0); }, [isSignedIn]);
  useEffect(() => { setFilterCategory(""); }, [activeTab]);

  // Close filter on outside click
  useEffect(() => {
    if (!showFilter) return;
    const h = (e: MouseEvent) => { if (filterRef.current && !filterRef.current.contains(e.target as Node)) setShowFilter(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [showFilter]);

  // Load global member list once (Explore / Founders / Companies)
  const loadMembers = useCallback(() => {
    setMembersLoading(true);
    setMembersError(false);
    api.getCircleMembers("explore")
      .then(data => setMembers(data))
      .catch(() => setMembersError(true))
      .finally(() => setMembersLoading(false));
  }, []);

  useEffect(() => { loadMembers(); }, [loadMembers]);

  // Load suggested members when Suggested tab is first opened
  const loadSuggested = useCallback(() => {
    setSuggestedLoading(true);
    setSuggestedError(false);
    api.getCircleMembers("suggested")
      .then(data => { setSuggested(data); setSuggestedLoaded(true); })
      .catch(() => setSuggestedError(true))
      .finally(() => setSuggestedLoading(false));
  }, []);

  useEffect(() => {
    if (tabName !== "Suggested" || suggestedLoaded) return;
    loadSuggested();
  }, [tabName, suggestedLoaded, loadSuggested]);

  // Feed loading
  const loadFeed = useCallback((cursor = 0, mode: "for-you" | "following" | "trending" = "for-you") => {
    const key = `${mode}:${cursor}`;
    if (inFlight.current === key) return;
    inFlight.current = key;
    setFeedLoading(true);
    setFeedError(false);
    api.getCircleFeed(mode, cursor, 20)
      .then(data => {
        const raw = (data.items ?? []).filter((item: any) => !removedIds.has(item.id));
        if (cursor === 0) {
          setFeedItems(raw);
        } else {
          setFeedItems(prev => {
            const ids = new Set(prev.map((p: any) => p.id));
            return [...prev, ...raw.filter((p: any) => !ids.has(p.id))];
          });
        }
        setFeedCursor(data.nextCursor ?? cursor + 20);
        setFeedHasMore(data.hasMore ?? false);
      })
      .catch(() => { setFeedError(true); })
      .finally(() => { setFeedLoading(false); inFlight.current = null; });
  }, [removedIds]);

  // Reload feed on tab change
  useEffect(() => {
    if (!isFeedTab) return;
    setFeedItems([]);
    setFeedCursor(0);
    setFeedHasMore(true);
    loadFeed(0, feedMode);
  }, [activeTab]);

  // Infinite scroll
  useEffect(() => {
    if (!isFeedTab || !sentinelRef.current || !feedHasMore || feedLoading || feedError) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) loadFeed(feedCursor, feedMode);
    }, { threshold: 0.1 });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [feedCursor, feedHasMore, feedLoading, feedError, isFeedTab, feedMode]);

  // Member list per tab — Suggested uses its own server-ranked slice
  const getDisplayMembers = () => {
    // Suggested uses dedicated personalized fetch
    if (tabName === "Suggested") {
      let list = [...suggested];
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        list = list.filter(m => m.name.toLowerCase().includes(q) || (m.title ?? "").toLowerCase().includes(q));
      }
      return list;
    }

    let list = [...members];

    switch (tabName) {
      case "Trending":
        list = list.sort((a, b) => (b.velocityScore ?? 0) - (a.velocityScore ?? 0));
        break;
      case "Following":
        list = list.filter(m => isFollowingUser({ following, followingLoaded, userId: m.id, listHint: m.isFollowing }))
          .sort((a, b) => (b.mutualFollows ?? 0) - (a.mutualFollows ?? 0) || b.score - a.score);
        break;
      case "Suggested":
        // fallback (should not reach here)
        list = list.filter(m => !isFollowingUser({ following, followingLoaded, userId: m.id, listHint: m.isFollowing }))
          .sort((a, b) => b.score - a.score)
          .slice(0, 20);
        break;
      case "Founders":
        // Individual people (not companies), sorted by full score
        list = list.filter(m => !m.isCompany)
          .sort((a, b) => b.score - a.score);
        break;
      case "Companies":
        // Company accounts only, sorted by full score
        list = list.filter(m => m.isCompany)
          .sort((a, b) => b.score - a.score);
        break;
      default: // Explore — all members, full score
        list = list.sort((a, b) => b.score - a.score);
    }

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(m => m.name.toLowerCase().includes(q) || (m.title ?? "").toLowerCase().includes(q));
    }

    // Category dropdown filter
    if (filterCategory) {
      list = list.filter(m => {
        const title = (m.title ?? "").toLowerCase();
        switch (filterCategory) {
          case "creators": return title.includes("creator") || title.includes("founder");
          case "investor": return title.includes("investor") || title.includes("entrepreneur");
          case "ceo": return title.includes("ceo");
          case "other": return !title.includes("creator") && !title.includes("founder") && !title.includes("investor") && !title.includes("entrepreneur") && !title.includes("ceo");
          case "followed": return isFollowingUser({ following, followingLoaded, userId: m.id, listHint: m.isFollowing });
          default: return true;
        }
      });
    }

    return list;
  };

  const displayMembers = getDisplayMembers();

  // Feed search filter
  const displayFeedItems = searchQuery.trim()
    ? feedItems.filter(item =>
      item.content?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.member?.name?.toLowerCase().includes(searchQuery.toLowerCase())
    )
    : feedItems.filter(item => !removedIds.has(item.id));

  const handleRemove = useCallback((id: number) => {
    setRemovedIds(prev => new Set([...prev, id]));
  }, []);

  const handlePostCreated = useCallback(() => {
    setShowCreatePost(false);
    setFeedItems([]);
    setFeedCursor(0);
    setFeedHasMore(true);
    loadFeed(0, feedMode);
  }, [feedMode, loadFeed]);

  return (
    <>
      <main className="flex-1 min-w-0 px-4 sm:px-6 bg-background overflow-y-auto">
        {/* Sticky header */}
        <div className="sticky top-0 bg-background z-30 pt-1 pb-3 md:py-4 -mx-4 px-4 md:-mx-4 md:px-4 lg:-mx-6 lg:px-6 border-b border-border md:border-b-0">
          <div className="flex items-center justify-between mb-3 md:mb-4">
            {showSearch ? (
              <div className="flex-1 flex items-center gap-2">
                <div className="flex-1 relative">
                  <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search circle..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    onKeyDown={e => { if (e.key === "Escape") { setShowSearch(false); setSearchQuery(""); } }}
                    autoFocus
                    className="w-full pl-9 pr-4 py-2 rounded-full bg-card text-sm outline-none focus:ring-2 focus:ring-accent/20"
                  />
                </div>
                <button onClick={() => { setShowSearch(false); setSearchQuery(""); }} className="p-2 hover:bg-card rounded-lg">
                  <X className="w-5 h-5 text-muted" />
                </button>
              </div>
            ) : (
              <>
                <h1 className="text-xl font-semibold text-foreground">Circle</h1>
                <div className="flex items-center gap-1">
                  <button onClick={() => setShowSearch(true)} className="p-2 hover:bg-card rounded-lg">
                    <Search className="w-5 h-5 text-muted" />
                  </button>
                  {!isFeedTab && (
                    <div className="relative" ref={filterRef}>
                      <button onClick={() => setShowFilter(!showFilter)} className={`p-2 rounded-lg relative ${showFilter ? "bg-card" : "hover:bg-card"}`}>
                        <Filter className="w-5 h-5 text-muted" />
                        {filterCategory && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-accent" />}
                      </button>
                      {showFilter && (
                        <div className="absolute right-0 top-full mt-2 w-52 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-2 z-30">
                          <div className="px-3 py-2 text-xs text-muted font-medium border-b border-subtle mb-1">Filter by</div>
                          {["", "investor", "ceo", "other"].map(cat => (
                            <button key={cat} onClick={() => { setFilterCategory(cat); setShowFilter(false); }}
                              className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-card ${filterCategory === cat ? "text-foreground font-medium" : "text-muted"}`}>
                              <span>{cat === "" ? "All" : cat === "investor" ? "Investor & Entrepreneur" : cat === "ceo" ? "CEO" : "Other"}</span>
                              {filterCategory === cat && cat !== "" && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
                            </button>
                          ))}
                          {isSignedIn && (
                            <button onClick={() => { setFilterCategory("followed"); setShowFilter(false); }}
                              className={`w-full px-3 py-2 text-left text-sm flex items-center justify-between hover:bg-card ${filterCategory === "followed" ? "text-foreground font-medium" : "text-muted"}`}>
                              <span>Followed</span>
                              {filterCategory === "followed" && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-2 -mx-4 px-4 md:-mx-4 md:px-4 lg:-mx-6 lg:px-6">
            {visibleTabs.map((tab, i) => (
              <button key={tab} onClick={() => setActiveTab(i)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${i === activeTab ? "bg-accent-strong text-white" : "bg-card text-muted-strong hover:bg-card-hover border border-border"}`}>
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="pt-4 pb-6 space-y-3">
          {isNormal && <NormalUserBanner />}
          {isCircle && isFeedTab && (
            <div className="mb-4 rounded-xl border border-border p-3.5 flex items-center gap-3 bg-background hover:border-border-strong transition-colors">
              <div className="w-10 h-10 rounded-full bg-card overflow-hidden flex-shrink-0 flex items-center justify-center font-bold text-sm text-muted">
                {userProfile?.avatar ? (
                  <Image src={userProfile.avatar} alt="" width={40} height={40} className="w-full h-full object-cover" />
                ) : (
                  <span>{userProfile?.name?.charAt(0) || "C"}</span>
                )}
              </div>
              <button
                onClick={() => setShowCreatePost(true)}
                className="flex-1 text-left px-4 py-2.5 rounded-full bg-card hover:bg-card-hover transition-colors text-sm text-muted"
              >
                Share an update with Circle...
              </button>
            </div>
          )}

          {/* Feed tabs — For You / Following / Trending */}
          {isFeedTab ? (
            <>
              {feedItems.length === 0 && feedLoading ? (
                <CircleSkeleton isFeed />
              ) : displayFeedItems.length > 0 ? (
                displayFeedItems.map(item => (
                  <CirclePostCard key={item.id} item={item} onRemove={handleRemove} showRank={false} />
                ))
              ) : !feedLoading ? (
                feedError ? (
                  <div className="flex flex-col items-center gap-2 py-8 text-center" role="alert">
                    <p className="text-muted text-sm">We could not load Circle posts. Check your connection and try again.</p>
                    <button onClick={() => loadFeed(0, feedMode)} className="min-h-11 px-3 text-sm font-medium text-accent hover:underline">Try again</button>
                  </div>
                ) : (
                  <p className="text-muted text-sm text-center py-8">
                    {searchQuery.trim() ? "No posts match your search." : tabName === "Following" ? "Follow Circle members to see their posts here." : "No posts to show."}
                  </p>
                )
              ) : null}
              {feedError && feedItems.length > 0 && !feedLoading && (
                <div className="flex items-center justify-center gap-2 py-3" role="status">
                  <p className="text-xs text-muted">Could not load more Circle posts.</p>
                  <button onClick={() => loadFeed(feedCursor, feedMode)} className="min-h-11 px-2 text-xs font-medium text-accent hover:underline">Retry</button>
                </div>
              )}
              {feedHasMore && <div ref={sentinelRef} className="h-4" />}
              {feedLoading && feedItems.length > 0 && (
                <div className="flex justify-center py-4">
                  <Loader2 className="w-5 h-5 animate-spin text-muted" />
                </div>
              )}
            </>
          ) : (
            /* Member-list tabs — Explore / Suggested / Founders / Companies / Following */
            <div className="space-y-1">
              {(tabName === "Suggested" ? suggestedLoading : membersLoading) ? (
                <CircleSkeleton isFeed={false} />
              ) : displayMembers.length > 0 ? (
                displayMembers.map(m => (
                  <CircleProfileRow key={m.id} member={m} showRank={showRank} pathname={pathname} />
                ))
              ) : (tabName === "Suggested" ? suggestedError : membersError) ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center" role="alert">
                  <p className="text-muted text-sm">We could not load members. Check your connection and try again.</p>
                  <button onClick={tabName === "Suggested" ? loadSuggested : loadMembers} className="min-h-11 px-3 text-sm font-medium text-accent hover:underline">Try again</button>
                </div>
              ) : (
                <p className="text-muted text-sm text-center py-8">
                  {tabName === "Following" ? "You're not following any Circle members yet."
                    : tabName === "Suggested" ? "No new people to suggest right now."
                      : tabName === "Companies" ? "No company Circle accounts found."
                        : searchQuery.trim() ? "No members match your search."
                          : filterCategory ? "No members found."
                            : "No members to show."}
                </p>
              )}
            </div>
          )}
        </div>
      </main>
      <RightSidebar />

      {showCreatePost && (
        <PostComposer onClose={() => setShowCreatePost(false)} onPosted={handlePostCreated} />
      )}
    </>
  );
}
