"use client";
// "View all" for Suggested Profiles: the full list with the same reasons and follow buttons.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Heart, MessageCircle } from "lucide-react";
import { api } from "@/app/lib/api";
import { SuggestedProfiles, RecentStories, AdCard } from "@/app/lib/shared-components";
import { Avatar } from "@/app/components/Avatar";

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
      <div className="rounded-xl border border-border overflow-hidden divide-y divide-border">
        {posts.map((post, i) => {
          const title = post.title || post.content?.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim().slice(0, 120) || "View post";
          return (
            <Link
              key={post.id}
              href={post.type === "article" ? `/article/${post.id}` : `/?open=${post.id}`}
              className="flex gap-3 p-3 hover:bg-surface-raised transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent/40"
            >
              <span className="w-4 flex-shrink-0 text-sm font-semibold text-muted tabular-nums">{i + 1}</span>
              <span className="flex-1 min-w-0">
                {post.user?.name && (
                  <span className="flex items-center gap-1.5 mb-1">
                    <Avatar src={post.user.avatar} name={post.user.name} alt="" size={18} />
                    <span className="text-[11px] text-muted truncate">{post.user.name}</span>
                  </span>
                )}
                <span className="block text-sm font-medium leading-snug text-foreground line-clamp-2 break-words">{title}</span>
                <span className="flex items-center gap-3 mt-1.5 text-[11px] text-muted">
                  <span className="flex items-center gap-1"><Heart className="w-3 h-3" />{post.stats?.likes || 0}</span>
                  <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" />{post.stats?.comments || 0}</span>
                </span>
              </span>
              {post.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={post.image} alt="" className="w-14 h-14 flex-shrink-0 rounded-lg object-cover bg-card" />
              )}
            </Link>
          );
        })}
      </div>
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
