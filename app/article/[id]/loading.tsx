/**
 * UX-20: a route-shaped skeleton for the article page.
 *
 * This is the landing point for shared links and search results, and it does
 * real database work per request (getArticle, plus generateMetadata). All 54
 * routes previously fell back to the single generic app/loading.tsx — a
 * centred "Loading page…" card that matches nothing. This mirrors the actual
 * article layout, so the page settles into place instead of jumping.
 *
 * Only this route gets one for now: a skeleton has to match the page it stands
 * in for, and a feed-shaped placeholder in front of Settings or Messages would
 * be worse than none. The remaining routes want their own shapes.
 */
export default function Loading() {
  return (
    <div className="h-screen overflow-y-auto bg-background" role="status" aria-live="polite">
      <span className="sr-only">Loading article…</span>

      {/* Nav bar */}
      <div className="border-b border-subtle px-6 py-4 max-w-3xl mx-auto flex items-center justify-between">
        <div className="h-5 w-20 rounded bg-subtle animate-pulse" />
        <div className="h-4 w-14 rounded bg-card animate-pulse" />
      </div>

      <div className="max-w-3xl mx-auto px-6 py-10 flex flex-col gap-4">
        {/* Tags */}
        <div className="flex gap-2">
          <div className="h-3 w-16 rounded bg-subtle animate-pulse" />
          <div className="h-3 w-20 rounded bg-subtle animate-pulse" />
        </div>

        {/* Title — two lines, as most headlines wrap */}
        <div className="flex flex-col gap-2.5">
          <div className="h-8 w-full rounded bg-card-hover animate-pulse" />
          <div className="h-8 w-3/5 rounded bg-card-hover animate-pulse" />
        </div>

        {/* Author row */}
        <div className="flex items-center gap-3 mt-1">
          <div className="h-11 w-11 rounded-full bg-card-hover animate-pulse flex-shrink-0" />
          <div className="flex flex-col gap-1.5">
            <div className="h-4 w-32 rounded bg-subtle animate-pulse" />
            <div className="h-3 w-48 rounded bg-card animate-pulse" />
          </div>
        </div>

        {/* Cover image */}
        <div className="w-full h-64 rounded-xl bg-subtle animate-pulse mt-2" />

        {/* Body copy */}
        <div className="flex flex-col gap-2.5 mt-2">
          <div className="h-4 w-full rounded bg-card animate-pulse" />
          <div className="h-4 w-full rounded bg-card animate-pulse" />
          <div className="h-4 w-11/12 rounded bg-card animate-pulse" />
          <div className="h-4 w-4/5 rounded bg-card animate-pulse" />
        </div>
      </div>
    </div>
  );
}
