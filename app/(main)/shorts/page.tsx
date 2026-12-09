"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { Search, X, Play, ChevronDown, MapPin } from "lucide-react";
import { ShortCard, ShortViewer, mapShort } from "@/app/lib/shorts-viewer";
import { allCountries } from "@/app/lib/countries";

// ─── Categories ───
const categories = [
  { id: "all", label: "All" },
  { id: "tech", label: "Tech" },
  { id: "business", label: "Business" },
  { id: "startups", label: "Startups" },
  { id: "finance", label: "Finance" },
  { id: "lifestyle", label: "Lifestyle" },
  { id: "education", label: "Education" },
  { id: "entertainment", label: "Entertainment" },
  { id: "news", label: "News" },
  { id: "travel", label: "Travel" },
];

// ─── Countries ───
const countries = [
  { code: "all", name: "All Countries" },
  ...allCountries,
];

// ─── Main Page ───
export default function ShortsPage() {
  const [shortsData, setShortsData] = useState<any[] | null>(null);
  const [shortsError, setShortsError] = useState(false);
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeCountry, setActiveCountry] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [showCountryDropdown, setShowCountryDropdown] = useState(false);
  const [viewingShort, setViewingShort] = useState<number | null>(null);
  const countryRef = useRef<HTMLDivElement>(null);
  // Load-more state. Only used when the server returns a paged feed (feedV2);
  // otherwise the page behaves exactly as before (one page).
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const loadShorts = useCallback(() => {
    setShortsData(null);
    setShortsError(false);
    setNextCursor(null);
    setHasMore(false);
    // One key per user-initiated load so a retry reuses the same server session.
    const rk = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : null;
    fetch(rk ? `/api/shorts/feed?rk=${encodeURIComponent(rk)}` : "/api/shorts/feed")
      .then(r => {
        if (!r.ok) throw new Error("Could not load shorts");
        return r.json();
      })
      .then(d => {
        setShortsData((d.shorts ?? []).map(mapShort));
        if (d.feedV2 && d.hasMore && d.nextCursor) {
          setNextCursor(d.nextCursor);
          setHasMore(true);
        }
      })
      .catch(() => {
        setShortsData([]);
        setShortsError(true);
      });
  }, []);

  useEffect(() => { loadShorts(); }, [loadShorts]);

  const loadMore = useCallback(() => {
    if (!nextCursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    fetch(`/api/shorts/feed?cursor=${encodeURIComponent(nextCursor)}`)
      .then(r => {
        if (!r.ok) throw new Error("Could not load more shorts");
        return r.json();
      })
      .then(d => {
        const fresh = (d.shorts ?? []).map(mapShort);
        setShortsData(prev => {
          const have = new Set((prev ?? []).map((x: any) => x.id));
          return [...(prev ?? []), ...fresh.filter((x: any) => !have.has(x.id))];
        });
        if (d.hasMore && d.nextCursor) setNextCursor(d.nextCursor);
        else { setNextCursor(null); setHasMore(false); }
      })
      .catch(() => { /* keep what is loaded; the sentinel retries on next intersect */ })
      .finally(() => { loadingMoreRef.current = false; });
  }, [nextCursor]);

  // Infinite scroll: fetch the next page when the sentinel below the grid comes into view.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!hasMore || !el) return;
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) loadMore(); }, { rootMargin: "400px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadMore, shortsData]);

  const handleLikeChange = (id: number, liked: boolean) => {
    setShortsData(prev => prev ? prev.map(s => s.id === id ? { ...s, liked, likes: Math.max(0, s.likes + (liked ? 1 : -1)) } : s) : prev);
  };
  const handleSaveChange = (id: number, saved: boolean) => {
    setShortsData(prev => prev ? prev.map(s => s.id === id ? { ...s, saved } : s) : prev);
  };
  const handleViewed = (id: number) => {
    setShortsData(prev => prev ? prev.map(s => s.id === id ? { ...s, views: s.views + 1 } : s) : prev);
  };
  const handleCommentCountChange = (id: number, count: number) => {
    setShortsData(prev => prev ? prev.map(s => s.id === id ? { ...s, comments: count } : s) : prev);
  };

  // Close country dropdown on outside click
  useEffect(() => {
    if (!showCountryDropdown) return;
    const handler = (e: MouseEvent) => {
      if (countryRef.current && !countryRef.current.contains(e.target as Node)) setShowCountryDropdown(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showCountryDropdown]);

  const allShorts = shortsData ?? [];

  // Filter shorts
  const filtered = allShorts.filter(s => {
    if (activeCategory !== "all" && s.category !== activeCategory) return false;
    if (activeCountry !== "all" && s.country !== activeCountry) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      if (!s.title.toLowerCase().includes(q) && !s.creator.name.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const activeShort = viewingShort ? filtered.find(s => s.id === viewingShort) || allShorts.find(s => s.id === viewingShort) : null;
  const activeCountryName = countries.find(c => c.code === activeCountry)?.name || "All Countries";
  const hasActiveFilters = activeCategory !== "all" || activeCountry !== "all" || !!searchQuery;

  return (
    <>
      <main className="flex-1 min-w-0 bg-background overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-background z-30 pt-1 pb-3 md:py-4 px-4 sm:px-6 border-b border-border">
          <div className="flex items-center justify-between gap-3 mb-3">
            {showSearch ? (
              <div className="flex-1 flex items-center gap-2">
                <div className="flex-1 relative">
                  <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search shorts..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                    className="w-full pl-9 pr-4 py-2 rounded-full bg-card text-sm outline-none focus:ring-2 focus:ring-accent/20 transition-all"
                  />
                </div>
                <button onClick={() => { setShowSearch(false); setSearchQuery(""); }} className="min-h-10 min-w-10 flex items-center justify-center p-2 hover:bg-card rounded-lg transition-colors">
                  <X className="w-5 h-5 text-muted" />
                </button>
              </div>
            ) : (
              <>
                <h1 className="shrink-0 text-xl font-semibold text-foreground">Shorts</h1>
                <div className="flex items-center gap-2">
                  {/* Country filter */}
                  <div className="relative" ref={countryRef}>
                    <button
                      onClick={() => setShowCountryDropdown(!showCountryDropdown)}
                      aria-label={`Filter Shorts by country: ${activeCountry === "all" ? "All Countries" : activeCountryName}`}
                      className={`min-h-10 min-w-10 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        activeCountry !== "all"
                          ? "bg-accent/10 text-accent border border-accent/20"
                          : "bg-card text-muted-strong border border-border hover:bg-card-hover"
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span className="hidden max-w-32 truncate sm:inline">{activeCountry === "all" ? "Country" : activeCountryName}</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                    {showCountryDropdown && (
                      <div className="absolute right-0 top-full mt-2 w-52 bg-background rounded-xl shadow-[0_4px_20px_rgba(0,0,0,0.12)] border border-border py-1 z-40 max-h-[50dvh] overflow-y-auto overscroll-contain sm:max-h-72">
                        {countries.map(c => (
                          <button
                            key={c.code}
                            onClick={() => { setActiveCountry(c.code); setShowCountryDropdown(false); }}
                            className={`w-full min-h-11 px-4 py-2.5 text-left text-sm transition-colors flex items-center justify-between ${
                              activeCountry === c.code ? "bg-accent-strong/10 text-accent" : "hover:bg-card text-foreground"
                            }`}
                          >
                            {c.name}
                            {activeCountry === c.code && (
                              <div className="w-4 h-4 rounded-full bg-accent flex items-center justify-center">
                                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button onClick={() => setShowSearch(true)} className="min-h-10 min-w-10 flex items-center justify-center p-2 hover:bg-card rounded-lg transition-colors">
                    <Search className="w-5 h-5 text-muted" />
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Category tabs */}
          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4 sm:-mx-6 sm:px-6">
            {categories.map(cat => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                className={`min-h-10 px-3 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                  cat.id === activeCategory
                    ? "bg-accent-strong text-white"
                    : "bg-card text-muted-strong hover:bg-card-hover hover:text-foreground border border-border"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Active filter indicators */}
        {(activeCountry !== "all" || searchQuery) && (
          <div className="px-4 sm:px-6 pt-3 flex items-center gap-2 flex-wrap">
            {activeCountry !== "all" && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card text-xs text-muted-strong">
                <MapPin className="w-3 h-3" />
                {activeCountryName}
                <button onClick={() => setActiveCountry("all")} className="ml-0.5 hover:text-foreground"><X className="w-3 h-3" /></button>
              </span>
            )}
            {searchQuery && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-card text-xs text-muted-strong">
                <Search className="w-3 h-3" />
                &ldquo;{searchQuery}&rdquo;
                <button onClick={() => setSearchQuery("")} className="ml-0.5 hover:text-foreground"><X className="w-3 h-3" /></button>
              </span>
            )}
          </div>
        )}

        {/* Video grid */}
        <div className="p-4 sm:p-6">
          {shortsData === null ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="aspect-[9/16] rounded-xl bg-card animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="min-h-[35vh] max-w-sm mx-auto px-4 py-16 sm:py-20 flex flex-col items-center justify-center text-center" role={shortsError ? "alert" : undefined}>
              <Play aria-hidden="true" className="w-12 h-12 text-muted mb-3" />
              {shortsError ? (
                <>
                  <p className="text-muted text-sm">We could not load Shorts. Check your connection and try again.</p>
                  <button onClick={loadShorts} className="mt-3 min-h-11 px-3 text-sm text-accent font-medium hover:underline">Try again</button>
                </>
              ) : hasActiveFilters ? (
                <>
                  <p className="text-muted text-sm">No shorts found matching your filters.</p>
                  <button
                    onClick={() => { setActiveCategory("all"); setActiveCountry("all"); setSearchQuery(""); }}
                    className="mt-3 min-h-11 px-3 text-sm text-accent font-medium hover:underline"
                  >
                    Clear filters
                  </button>
                </>
              ) : (
                <p className="text-muted text-sm">No shorts right now.</p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {filtered.map(short => (
                <ShortCard key={short.id} short={short} onClick={() => setViewingShort(short.id)} />
              ))}
            </div>
          )}
          {hasMore && <div ref={sentinelRef} aria-hidden="true" className="h-8" />}
        </div>
      </main>

      {/* Full screen viewer */}
      {activeShort && (
        <ShortViewer
          short={activeShort}
          shorts={filtered}
          onClose={() => setViewingShort(null)}
          onNavigate={(id) => setViewingShort(id)}
          onLikeChange={handleLikeChange}
          onSaveChange={handleSaveChange}
          onViewed={handleViewed}
          onCommentCountChange={handleCommentCountChange}
        />
      )}
    </>
  );
}
