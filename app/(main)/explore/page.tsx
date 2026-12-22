"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useContext, useEffect, useRef, useCallback } from "react";
import { usePathname } from "next/navigation";
import { Search, X, Users, Heart, TrendingUp, BrainCircuit, BriefcaseBusiness, ChartColumnIncreasing, Laptop, Newspaper, Trophy, Globe, Leaf, ChevronRight, Loader2, type LucideIcon } from "lucide-react";
import { FollowingContext, AuthContext } from "@/app/lib/contexts";
import { isFollowingUser } from "@/lib/follow-state";
import { exploreTabs, exploreSubTabs } from "@/app/lib/data";
import { VerifiedBadge, AlbizLogo, RightSidebar } from "@/app/lib/shared-components";
import { api } from "@/app/lib/api";
import { Avatar } from "@/app/components/Avatar";
import { usePullToRefresh } from "@/app/lib/use-pull-to-refresh";

type ExploreTab = "all" | "investor" | "entrepreneur" | "ceo" | "other" | "followed";
type ExploreSub = "top" | "latest" | "people" | "companies";

const TAB_MODE: Record<string, ExploreTab> = {
  "All": "all", "Investor": "investor", "Entrepreneur": "entrepreneur",
  "CEO": "ceo", "Other": "other", "Followed": "followed",
};
const SUB_MODE: Record<string, ExploreSub> = {
  "Top": "top", "Latest": "latest", "People": "people", "Companies": "companies",
};

// ── Trending posts — Instagram-style grid ────────────────────────────────────

const TAG_BG: Record<string, string> = {
  technology: "from-indigo-900 to-slate-900",
  ai: "from-cyan-900 to-slate-900",
  news: "from-zinc-800 to-zinc-900",
  business: "from-blue-900 to-slate-900",
  health: "from-emerald-900 to-slate-900",
  science: "from-blue-900 to-indigo-900",
  finance: "from-amber-900 to-slate-900",
  design: "from-purple-900 to-slate-900",
  sports: "from-green-900 to-slate-900",
};
function getTagBg(tags: string[]) {
  return TAG_BG[(tags?.[0] ?? "").toLowerCase()] ?? "from-slate-800 to-slate-900";
}

type TopicStyle = { icon: LucideIcon; iconBg: string; iconColor: string };
const TOPIC_STYLES: { keywords: string[]; style: TopicStyle }[] = [
  { keywords: ["ai", "gpt", "ml", "machine", "saas"],       style: { icon: BrainCircuit,            iconBg: "#dbeafe", iconColor: "#2563eb" } },
  { keywords: ["finance", "fintech", "invest", "stock"],     style: { icon: ChartColumnIncreasing,   iconBg: "#dcfce7", iconColor: "#16a34a" } },
  { keywords: ["business", "startup", "uae", "entrepreneur"],style: { icon: BriefcaseBusiness,       iconBg: "#e0e7ff", iconColor: "#4338ca" } },
  { keywords: ["tech", "web3", "web", "digital", "software"],style: { icon: Laptop,                 iconBg: "#f3e8ff", iconColor: "#7c3aed" } },
  { keywords: ["news", "media", "press"],                    style: { icon: Newspaper,               iconBg: "#fef3c7", iconColor: "#d97706" } },
  { keywords: ["sport", "fitness", "game", "athlete"],       style: { icon: Trophy,                  iconBg: "#ffedd5", iconColor: "#ea580c" } },
  { keywords: ["crypto", "blockchain", "nft"],               style: { icon: Globe,                   iconBg: "#faf5ff", iconColor: "#7c3aed" } },
  { keywords: ["climate", "green", "sustain", "eco"],        style: { icon: Leaf,                    iconBg: "#dcfce7", iconColor: "#16a34a" } },
];
const DEFAULT_TOPIC_STYLE: TopicStyle = { icon: Globe, iconBg: "#f1f5f9", iconColor: "#475569" };

function getTopicStyle(name: string): TopicStyle {
  const lower = name.toLowerCase();
  for (const { keywords, style } of TOPIC_STYLES) {
    if (keywords.some(k => lower.includes(k))) return style;
  }
  return DEFAULT_TOPIC_STYLE;
}

function TrendingPostCard({ post, large = false, rank }: { post: any; large?: boolean; rank?: number }) {
  const title  = post.title || post.content?.replace(/<[^>]*>/g, "").slice(0, 100) || "";
  const desc   = post.description || "";
  const tag    = post.tags?.[0] ?? null;
  const likes  = post.stats?.likes ?? "0";
  const author = post.user?.name ?? "";
  const href   = post.type === "article" ? `/article/${post.id}` : `/?open=${post.id}`;
  const hasImg = !!post.image;

  const cardContent = (
    <div
      className={`relative w-full overflow-hidden shadow-sm hover:shadow-md transition-shadow ${large ? "aspect-[16/9] rounded-2xl" : "aspect-square rounded-xl"} ${!hasImg ? `bg-gradient-to-br ${getTagBg(post.tags ?? [])}` : ""}`}
    >
      {hasImg && (
        <Image
          src={post.image}
          alt={title}
          fill
          sizes={large ? "(max-width: 768px) 100vw, 800px" : "(max-width: 768px) 50vw, 33vw"}
          className="object-cover transition-transform duration-300 group-hover:scale-105"
        />
      )}
      {/* Rank Badge */}
      {rank && (
        <div className="absolute top-3 left-3 z-10">
          <span className="px-2 py-1 bg-black/50 backdrop-blur-md rounded-md text-white text-[10px] font-bold tracking-wider uppercase border border-white/20 shadow-sm flex items-center gap-1">
            <TrendingUp className="w-3 h-3 text-accent" /> #{rank} Trending
          </span>
        </div>
      )}

      {/* Stronger Gradient overlay for readability */}
      <div className={`absolute inset-0 bg-gradient-to-t ${large ? "from-black/90 via-black/40 to-transparent" : "from-black/80 via-black/20 to-transparent"}`} />

      {/* Overlay: title + desc + stats */}
      <div className={`absolute bottom-0 left-0 right-0 flex flex-col justify-end ${large ? "p-4 md:p-5" : "p-3 md:p-3.5"}`}>
        <p className={`text-white leading-snug line-clamp-2 drop-shadow ${large ? "text-[16px] md:text-[18px] font-bold mb-1.5" : "text-[13px] font-semibold mb-1.5"}`}>
          {title}
        </p>
        {large && desc && (
          <p className="text-white/80 text-[13px] line-clamp-2 mb-3 leading-snug">
            {desc}
          </p>
        )}
        <div className={`flex items-center justify-between ${large && !desc ? "mt-2" : large ? "" : "mt-1.5"}`}>
          {tag ? (
            <span className={`font-medium rounded-full bg-white/20 text-white backdrop-blur-sm truncate border border-white/10 ${large ? "text-[11px] px-2 py-0.5 max-w-[100px]" : "text-[10px] px-1.5 py-0.5 max-w-[80px]"}`}>
              {tag}
            </span>
          ) : <span />}
          <span className={`flex items-center gap-1 text-white/90 ${large ? "text-[12px]" : "text-[11px]"}`}>
            <Heart className={large ? "w-3.5 h-3.5" : "w-3 h-3"} />{likes}
          </span>
        </div>
      </div>
    </div>
  );

  const authorContent = author ? (
    post.user?.handle ? (
      <Link
        href={`/${post.user.handle}`}
        onClick={(e) => e.stopPropagation()}
        className={`inline-flex items-center gap-1.5 mt-2 hover:opacity-80 transition-opacity ${large ? "px-1" : "px-0.5"}`}
      >
        <Avatar src={post.user?.avatar} name={author} size={large ? 20 : 16} className="ring-1 ring-border" />
        <span className={`text-muted-strong truncate hover:text-accent transition-colors ${large ? "text-[13px] font-medium" : "text-xs font-medium"}`}>{author}</span>
      </Link>
    ) : (
      <div className={`flex items-center gap-1.5 mt-2 ${large ? "px-1" : "px-0.5"}`}>
        <Avatar src={post.user?.avatar} name={author} size={large ? 20 : 16} className="ring-1 ring-border" />
        <span className={`text-muted-strong truncate ${large ? "text-[13px] font-medium" : "text-xs font-medium"}`}>{author}</span>
      </div>
    )
  ) : null;

  return (
    <div className="block group">
      <Link href={href} className="block w-full">
        {cardContent}
      </Link>
      {authorContent}
    </div>
  );
}

// ── Mobile Carousel (native only) ────────────────────────────────────────────
function TrendingCarousel({ posts }: { posts: any[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const handleScroll = () => {
      const w = el.clientWidth;
      if (!w) return;
      setActiveIndex(Math.round(el.scrollLeft / w));
    };
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollTo = (idx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ left: idx * el.clientWidth, behavior: 'smooth' });
  };

  return (
    <div className="w-full">
      <div
        ref={scrollRef}
        className="flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
        style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
      >
        {posts.map((post, i) => (
          <div key={post.id} className="w-full flex-none snap-start px-2">
            <TrendingPostCard post={post} large rank={i + 1} />
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-1.5 mt-3 mb-1">
        {posts.map((_, i) => (
          <button
            key={i}
            onClick={() => scrollTo(i)}
            className={`h-1.5 rounded-full transition-all duration-200 ${i === activeIndex ? "w-5 bg-accent" : "w-1.5 bg-border-strong"}`}
            aria-label={`View slide ${i + 1}`}
          />
        ))}
      </div>
    </div>
  );
}

function TrendingPostsSkeleton() {
  return (
    <div className="p-3 space-y-2">
      <div className="w-full aspect-[16/9] rounded-xl bg-card-hover animate-pulse" />
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map(i => (
          <div key={i} className="aspect-square rounded-xl bg-card-hover animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function TrendingCarouselSkeleton() {
  return (
    <div className="w-full">
      <div className="w-full aspect-[16/9] rounded-2xl bg-card-hover animate-pulse" />
      <div className="flex justify-center gap-1.5 mt-3 mb-1">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className={`h-1.5 rounded-full bg-card-hover ${i === 0 ? "w-5" : "w-1.5"}`} />
        ))}
      </div>
    </div>
  );
}

// ── Skeletons ─────────────────────────────────────────────────────────────────

function UserCardSkeleton() {
  return (
    <div className="flex items-center gap-2.5 md:gap-3 p-2.5 md:p-3 rounded-xl border border-border bg-background animate-pulse">
      <div className="w-10 h-10 md:w-11 md:h-11 rounded-full bg-card-hover flex-shrink-0 ring-1 ring-border" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <div className="h-3.5 w-28 bg-card-hover rounded" />
          <div className="h-3.5 w-3.5 bg-card-hover rounded-full" />
        </div>
        <div className="h-3 w-40 bg-card-hover rounded" />
      </div>
      <div className="hidden sm:block h-7 w-14 bg-card-hover rounded-full flex-shrink-0" />
      <div className="h-7 w-16 bg-card-hover rounded-full flex-shrink-0" />
    </div>
  );
}

function ExploreSkeleton() {
  return (
    <div className="space-y-1.5 md:space-y-2">
      {Array.from({ length: 8 }).map((_, i) => <UserCardSkeleton key={i} />)}
    </div>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

export default function ExplorePage() {
  const pathname = usePathname();
  const [activeTab, setActiveTab]   = useState(0);
  const [activeSubTab, setActiveSubTab] = useState(0);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { following, followingLoaded, toggleFollow } = useContext(FollowingContext);
  const { isSignedIn, requireGuestAuth } = useContext(AuthContext);
  const [trendingTopics, setTrending]     = useState<any[]>([]);
  const [trendingPosts, setTrendingPosts] = useState<any[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);
  const [trendingError, setTrendingError] = useState(false);
  const [trendingSource, setTrendingSource] = useState<string>("loading");

  // Server-ranked user feed state
  const [exploreUsers, setExploreUsers]     = useState<any[]>([]);
  const [exploreLoading, setExploreLoading] = useState(true);
  const [exploreError, setExploreError] = useState(false);
  const [exploreCursor, setExploreCursor]   = useState(0);
  const [exploreHasMore, setExploreHasMore] = useState(true);
  const inFlight = useRef<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const tabMode = TAB_MODE[exploreTabs[activeTab]] ?? "all";
  const subMode = SUB_MODE[exploreSubTabs[activeSubTab]] ?? "top";

  const loadFeed = useCallback((cursor = 0, tab: ExploreTab = "all", sub: ExploreSub = "top") => {
    const key = `${tab}:${sub}:${cursor}`;
    if (inFlight.current === key) return;
    inFlight.current = key;
    setExploreLoading(true);
    setExploreError(false);
    api.getExploreFeed(tab, sub, cursor, 20)
      .then(data => {
        const raw = data.users ?? [];
        if (cursor === 0) {
          setExploreUsers(raw);
        } else {
          setExploreUsers(prev => {
            const ids = new Set(prev.map((u: any) => u.id));
            return [...prev, ...raw.filter((u: any) => !ids.has(u.id))];
          });
        }
        setExploreCursor(data.nextCursor ?? cursor + 20);
        setExploreHasMore(data.hasMore ?? false);
      })
      .catch(() => { setExploreError(true); })
      .finally(() => { setExploreLoading(false); inFlight.current = null; });
  }, []);

  // Reload on tab or sub change
  useEffect(() => {
    const tab = TAB_MODE[exploreTabs[activeTab]] ?? "all";
    const sub = SUB_MODE[exploreSubTabs[activeSubTab]] ?? "top";
    setExploreUsers([]);
    setExploreCursor(0);
    setExploreHasMore(true);
    loadFeed(0, tab, sub);
  }, [activeTab, activeSubTab]);

  const loadTrending = useCallback(async () => {
    setTrendingLoading(true);
    setTrendingError(false);
    const [topicsResult, postsResult] = await Promise.all([
      api.getTrending().then(result => ({ result, failed: false })).catch(() => ({ result: null, failed: true })),
      api.getExploreTrending(4).then(feed => ({ feed, failed: false })).catch(() => ({ feed: { posts: [] }, failed: true })),
    ]);
    if (topicsResult.result?.topics) {
      setTrending(topicsResult.result.topics);
      setTrendingSource(topicsResult.result.source);
    } else {
      setTrending([]);
      setTrendingSource("empty");
    }
    setTrendingPosts(postsResult.feed.posts ?? []);
    setTrendingError(topicsResult.failed || postsResult.failed);
    setTrendingLoading(false);
  }, []);

  // Pull-to-refresh
  const handlePullRefresh = useCallback(async () => {
    const tab = TAB_MODE[exploreTabs[activeTab]] ?? "all";
    const sub = SUB_MODE[exploreSubTabs[activeSubTab]] ?? "top";
    setExploreUsers([]);
    setExploreCursor(0);
    setExploreHasMore(true);
    setExploreError(false);
    inFlight.current = null;
    // Reload trending + users in parallel
    await Promise.all([
      api.getExploreFeed(tab, sub, 0, 20)
        .then(data => {
          setExploreUsers(data.users ?? []);
          setExploreCursor(data.nextCursor ?? 20);
          setExploreHasMore(data.hasMore ?? false);
        })
        .catch(() => { setExploreError(true); })
        .finally(() => { setExploreLoading(false); inFlight.current = null; }),
      loadTrending(),
    ]);
  }, [activeTab, activeSubTab, loadTrending]);

  const { containerRef: pullContainerRef, pullDistance, refreshing: pullRefreshing } = usePullToRefresh({
    onRefresh: handlePullRefresh,
  });

  // Infinite scroll
  useEffect(() => {
    if (!sentinelRef.current || !exploreHasMore || exploreLoading || exploreError) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) loadFeed(exploreCursor, tabMode, subMode);
    }, { threshold: 0.1 });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [exploreCursor, exploreHasMore, exploreLoading, exploreError, tabMode, subMode]);

  // Trending topics + trending posts (parallel)
  useEffect(() => { loadTrending(); }, [loadTrending]);

  const handleFollow = (userId: number) => {
    requireGuestAuth("follow", () => toggleFollow(userId));
  };

  // Client-side search filter (instant, no round-trip)
  const searchFiltered = searchQuery.trim()
    ? exploreUsers.filter(u => {
        const q = searchQuery.toLowerCase();
        return u.name.toLowerCase().includes(q) ||
               u.handle.toLowerCase().includes(q) ||
               (u.title ?? "").toLowerCase().includes(q);
      })
    : exploreUsers;

  const filteredTrending = searchQuery.trim()
    ? trendingTopics.filter(t => t.name.toLowerCase().includes(searchQuery.toLowerCase()))
    : trendingTopics;

  return (
    <>
      <main ref={pullContainerRef} className="flex-1 min-w-0 px-3 sm:px-4 md:px-6 bg-background overflow-y-auto overflow-x-hidden">
        {/* Pull-to-refresh indicator */}
        {(pullDistance > 0 || pullRefreshing) && (
          <div className="flex justify-center" style={{ height: pullRefreshing ? 40 : pullDistance, overflow: "hidden", transition: pullRefreshing ? "height 0.2s" : "none" }}>
            <div className="flex items-center justify-center py-2">
              <Loader2 className="w-5 h-5 text-muted" style={{ opacity: pullRefreshing ? 1 : Math.min(pullDistance / 64, 1), transform: `rotate(${pullDistance * 4}deg)`, animation: pullRefreshing ? "spin 1s linear infinite" : "none" }} />
            </div>
          </div>
        )}
        {/* Sticky header */}
        <div className="sticky top-0 bg-background z-30 pt-1 pb-2 md:pt-3 md:pb-3 -mx-4 px-4 md:-mx-4 md:px-4 lg:-mx-6 lg:px-6 border-b border-border md:border-b-0">
          <div className="flex items-center justify-between">
            {showSearch ? (
              <div className="flex-1 flex items-center gap-2">
                <div className="flex-1 relative">
                  <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search people..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    autoFocus
                    className="w-full pl-9 pr-4 py-2 rounded-full bg-card text-sm outline-none focus:ring-2 focus:ring-accent/20"
                  />
                </div>
                <button
                  onClick={() => { setShowSearch(false); setSearchQuery(""); }}
                  className="p-2 hover:bg-card rounded-lg"
                >
                  <X className="w-5 h-5 text-muted" />
                </button>
              </div>
            ) : (
              <>
                <h1 className="text-xl font-semibold text-foreground">Explore</h1>
                <button onClick={() => setShowSearch(true)} className="p-2 hover:bg-card rounded-lg">
                  <Search className="w-5 h-5 text-muted" />
                </button>
              </>
            )}
          </div>
        </div>

        <div className="pt-2 pb-6 flex flex-col gap-3 md:gap-4">
          {/* Trending Now — Instagram-style grid */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-accent" />
                <span className="text-xs font-semibold text-foreground">Trending Now</span>
              </div>
              <Link href="/" className="text-[13px] px-2 py-1 text-accent hover:bg-accent/10 rounded-md transition-colors">See all</Link>
            </div>

            {/* Trending topic cards — horizontally scrollable */}
            {trendingLoading ? (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:-mx-6 sm:px-6 mb-3.5">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="w-[130px] h-[90px] flex-shrink-0 rounded-2xl bg-card-hover animate-pulse" />
                ))}
              </div>
            ) : filteredTrending.length > 0 && !searchQuery.trim() && (
              <div className="flex gap-2.5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:-mx-6 sm:px-6 mb-3.5 pb-0.5">
                {filteredTrending.slice(0, 6).map(topic => {
                  const { icon: Icon, iconBg, iconColor } = getTopicStyle(topic.name);
                  return (
                    <Link
                      key={topic.id}
                      href={`/?filter=${encodeURIComponent(topic.name)}`}
                      className="flex-shrink-0 w-[130px] h-[90px] rounded-2xl border border-border bg-background shadow-sm flex flex-col justify-between p-3 hover:border-border-strong hover:shadow transition-shadow"
                    >
                      {/* Top row: icon + arrow */}
                      <div className="flex items-start justify-between">
                        <div
                          className="w-[30px] h-[30px] rounded-xl flex items-center justify-center flex-shrink-0"
                          style={{ background: iconBg }}
                        >
                          <Icon style={{ color: iconColor }} className="w-[14px] h-[14px]" />
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-[#c4c4c4] mt-0.5 flex-shrink-0" />
                      </div>
                      {/* Bottom: name + count */}
                      <div>
                        <p className="text-foreground font-semibold text-[12px] leading-tight line-clamp-1">{topic.name}</p>
                        <p className="text-muted text-[10px] mt-0.5 leading-none">{topic.posts}</p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {trendingLoading ? (
              <>
                {/* Mobile skeleton — carousel shape */}
                <div className="md:hidden"><TrendingCarouselSkeleton /></div>
                {/* Desktop skeleton — grid shape */}
                <div className="hidden md:block"><TrendingPostsSkeleton /></div>
              </>
            ) : (() => {
              const visible = trendingPosts.filter(p =>
                !searchQuery.trim() ||
                (p.title ?? p.content ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
                p.tags?.some((t: string) => t.toLowerCase().includes(searchQuery.toLowerCase()))
              );
              if (visible.length === 0) {
                if (trendingError && !searchQuery.trim()) {
                  return (
                    <div className="flex flex-col items-center gap-2 py-6 text-center" role="alert">
                      <p className="text-muted text-xs">Trending content could not be loaded.</p>
                      <button onClick={loadTrending} className="min-h-11 px-3 text-xs font-medium text-accent hover:underline">Try again</button>
                    </div>
                  );
                }
                return (
                  <p className="text-muted text-xs text-center py-6">
                    {searchQuery.trim() ? "No trending posts match your search." : "No trending posts right now."}
                  </p>
                );
              }

              const displayPosts = visible.slice(0, 4);
              const [first, ...rest] = displayPosts;
              return (
                <>
                  {/* Mobile: one-card-at-a-time carousel */}
                  <div className="md:hidden">
                    <TrendingCarousel posts={displayPosts} />
                  </div>
                  {/* Desktop/tablet: featured + grid */}
                  <div className="hidden md:block space-y-2">
                    {first && <TrendingPostCard post={first} large />}
                    {rest.length > 0 && (
                      <div className={`grid gap-2 ${rest.length === 1 ? "grid-cols-1" : rest.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
                        {rest.map(post => (
                          <TrendingPostCard key={post.id} post={post} />
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

          </div>

          {/* Category + Sort tabs */}
          <div className="pt-2 mb-2 space-y-2.5">
            {/* Main category tabs */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:-mx-6 sm:px-6">
              {exploreTabs.filter(tab => isSignedIn || tab !== "Followed").map(tab => (
                <button
                  key={`main-${tab}`}
                  onClick={() => setActiveTab(exploreTabs.indexOf(tab))}
                  className={`px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap transition-colors flex-shrink-0 ${
                    exploreTabs.indexOf(tab) === activeTab
                      ? "bg-accent-strong text-white"
                      : "bg-card text-muted-strong hover:bg-card-hover border border-border"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            {/* Sort / view sub-tabs */}
            <div className="flex gap-1 -mx-4 px-4 sm:-mx-6 sm:px-6">
              {exploreSubTabs.map((tab, i) => (
                <button
                  key={`sub-${tab}`}
                  onClick={() => setActiveSubTab(i)}
                  className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                    i === activeSubTab
                      ? "text-accent-strong bg-accent-strong/10"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {/* User list */}
          <div className="space-y-1.5 md:space-y-2">
            {exploreUsers.length === 0 && exploreLoading ? (
              <ExploreSkeleton />
            ) : searchFiltered.length > 0 ? (
              searchFiltered.map((user, idx) => {
                const isFollowing = isFollowingUser({ following, followingLoaded, userId: user.id, listHint: user.isFollowing });
                const rank = user.rank ?? idx + 1;
                // Rank badges only on Top sub-tab — other orderings are chronological/filtered
                const showRank = activeSubTab === 0;
                return (
                  <div
                    key={user.id}
                    className={`flex items-center gap-3 md:gap-4 p-3 md:p-4 rounded-xl border transition-colors w-full ${
                      showRank && rank === 1
                        ? "border-accent/30 bg-accent-strong/5"
                        : "border-border bg-background hover:border-border-strong"
                    }`}
                  >
                    <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} className="flex min-w-0 flex-1 items-center gap-3 md:gap-4 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
                    <Avatar
                      src={user.avatar}
                      name={user.name}
                      size={44}
                      className={
                        user.hasStory
                          ? "ring-2 ring-accent ring-offset-2 ring-offset-background"
                          : "ring-1 ring-border"
                      }
                    />

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1 flex-nowrap">
                        <span className="font-medium text-[13px] md:text-sm text-foreground truncate">{user.name}</span>
                        {user.verified && <VerifiedBadge className="scale-90 flex-shrink-0" />}
                        {showRank && rank === 1 && (
                          <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-accent-strong text-white text-[10px] font-bold tracking-wider shadow-sm flex-shrink-0 uppercase">
                            <AlbizLogo size={10} /> #1
                          </span>
                        )}
                        {showRank && rank === 2 && (
                          <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-border-strong text-muted-strong text-[10px] font-bold tracking-wider flex-shrink-0 uppercase">
                            <AlbizLogo size={10} /> #2
                          </span>
                        )}
                        {showRank && rank === 3 && (
                          <span className="ml-2 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-card border border-border text-muted-strong text-[10px] font-bold tracking-wider flex-shrink-0 uppercase">
                            <AlbizLogo size={10} /> #3
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-muted block truncate">{user.title}</span>
                      {user.mutualFollows > 0 && (
                        <span className="text-[10px] text-muted flex items-center gap-1 mt-0.5">
                          <Users className="w-2.5 h-2.5" />
                          {user.mutualFollows} mutual {user.mutualFollows === 1 ? "follow" : "follows"}
                        </span>
                      )}
                    </div>
                    </Link>

                    <Link href={`/${user.handle}?from=${encodeURIComponent(pathname)}`} className="hidden sm:block px-2.5 py-1 md:px-3 md:py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised flex-shrink-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40">
                      View
                    </Link>
                    <button
                      aria-label={`${isFollowing ? "Unfollow" : "Follow"} ${user.name}`}
                      onClick={() => handleFollow(user.id)}
                      className={`min-h-10 px-3 py-1 md:px-3.5 md:py-1.5 text-xs font-medium rounded-full transition-all flex-shrink-0 ${
                        isFollowing
                          ? "bg-card text-foreground border border-border"
                          : "bg-accent-strong text-white hover:bg-accent-strong-hover"
                      }`}
                    >
                      {isFollowing ? "Following" : "Follow"}
                    </button>
                  </div>
                );
              })
            ) : !exploreLoading ? (
              exploreError ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center" role="alert">
                  <p className="text-muted text-sm">We could not load these results. Check your connection and try again.</p>
                  <button onClick={() => loadFeed(0, tabMode, subMode)} className="min-h-11 px-3 text-sm font-medium text-accent hover:underline">
                    Try again
                  </button>
                </div>
              ) : (
                <p className="text-muted text-sm text-center py-8">
                  {searchQuery.trim()
                    ? "No people match your search."
                    : activeTab !== 0
                      ? `No people found in ${exploreTabs[activeTab]}.`
                      : "No people to show."}
                </p>
              )
            ) : null}

            {exploreError && exploreUsers.length > 0 && !exploreLoading && (
              <div className="flex items-center justify-center gap-2 py-3 text-center" role="status">
                <p className="text-xs text-muted">Could not load more results.</p>
                <button onClick={() => loadFeed(exploreCursor, tabMode, subMode)} className="min-h-11 px-2 text-xs font-medium text-accent hover:underline">
                  Retry
                </button>
              </div>
            )}

            {/* Infinite scroll sentinel */}
            {exploreHasMore && !searchQuery.trim() && <div ref={sentinelRef} className="h-4" />}
            {exploreLoading && exploreUsers.length > 0 && (
              <div className="flex justify-center py-4">
                <div className="w-4 h-4 border-2 border-border border-t-accent rounded-full animate-spin" />
              </div>
            )}
          </div>
        </div>
      </main>
      <RightSidebar />

    </>
  );
}
