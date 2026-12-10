"use client";
// "View all" for Suggested Profiles: the full list with the same reasons and follow buttons.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { api } from "@/app/lib/api";
import { SuggestedProfiles, RecentStories, AdCard } from "@/app/lib/shared-components";

// The shared right sidebar would repeat this page's list and leave the column empty,
// so this page fills it with trending posts instead (stories and ad stay as elsewhere).
function TrendingList() {
  const [posts, setPosts] = useState<any[]>([]);
  useEffect(() => {
    api.getExploreTrending(5).then(d => setPosts(d.posts ?? [])).catch(() => {});
  }, []);
  if (posts.length === 0) return null;
  return (
    <div className="mb-5">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-foreground">Trending Now</span>
        <Link href="/explore" className="text-xs text-muted hover:text-muted-strong transition-colors">Explore</Link>
      </div>
      {posts.map(post => {
        const title = post.title || post.content?.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim().slice(0, 100) || "View post";
        return (
          <Link
            key={post.id}
            href={post.type === "article" ? `/article/${post.id}` : `/?post=${post.id}&fromTrending=true`}
            className="block py-2.5 -mx-1 px-1 rounded-lg hover:bg-surface-raised transition-colors"
          >
            <span className="block text-sm text-foreground line-clamp-2">{title}</span>
            {post.user?.name && <span className="block text-[11px] text-muted truncate mt-0.5">{post.user.name}</span>}
          </Link>
        );
      })}
    </div>
  );
}

export default function SuggestedProfilesPage() {
  const router = useRouter();
  return (
    <>
      <main className="flex-1 min-w-0 px-3 sm:px-4 md:px-6 bg-background overflow-y-auto overflow-x-hidden">
        {/* Full-bleed so scrolled rows (and their avatar rings) never show beside the header */}
        <div className="sticky top-0 z-30 bg-background -mx-3 px-3 sm:-mx-4 sm:px-4 md:-mx-6 md:px-6 py-2 md:py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <button
              onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
              aria-label="Back"
              className="p-2 -ml-2 hover:bg-card rounded-full"
            >
              <ArrowLeft className="w-5 h-5 text-muted-strong" />
            </button>
            <h1 className="text-xl font-semibold text-foreground">Suggested Profiles</h1>
          </div>
        </div>
        <div className="py-2 pb-6">
          <SuggestedProfiles full pathname="/explore/suggested" />
        </div>
      </main>
      <aside className="hidden xl:flex xl:flex-col xl:w-64 2xl:w-80 overflow-y-auto flex-shrink-0 px-4 2xl:px-6 py-6 border-l border-border bg-background">
        <RecentStories />
        <TrendingList />
        <div className="flex-1 flex flex-col min-h-0">
          <AdCard />
        </div>
      </aside>
    </>
  );
}
