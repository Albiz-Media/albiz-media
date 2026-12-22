"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Users } from "lucide-react";

export type PostMediaItem = { url: string; kind?: "image" | "video" };

const VIDEO_URL = /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i;

/** The post's media in order; old posts (and old API answers) only have `image`. */
export function mediaOf(post: { media?: PostMediaItem[] | null; image?: string | null }): PostMediaItem[] {
  if (Array.isArray(post.media) && post.media.length > 0) return post.media;
  return post.image ? [{ url: post.image, kind: VIDEO_URL.test(post.image) ? "video" : "image" }] : [];
}

function Slide({ item, index, total, priority, sizes }: { item: PostMediaItem; index: number; total: number; priority: boolean; sizes: string }) {
  const label = total > 1 ? `Photo ${index + 1} of ${total}` : "Post photo";
  if ((item.kind ?? (VIDEO_URL.test(item.url) ? "video" : "image")) === "video") {
    return <video src={item.url} controls muted playsInline preload="metadata" className="absolute inset-0 h-full w-full object-cover bg-black" aria-label={label} />;
  }
  return <Image src={item.url} alt={label} fill sizes={sizes} priority={priority} className="object-cover" draggable={false} />;
}

/**
 * One photo: shown exactly as before. Several: a swipeable row (native scroll-snap, so touch,
 * trackpad and keyboard all work), "2 / 3" in the corner, dots under it and arrows on hover.
 * Only the counter and dots change while swiping; the slides never re-render.
 */
function PostMediaCarouselInner({
  media,
  singleClassName = "aspect-[2/1]",
  multiClassName = "aspect-[4/3]",
  sizes = "(max-width: 768px) 100vw, 680px",
  className = "mb-3",
}: {
  media: PostMediaItem[];
  singleClassName?: string;
  multiClassName?: string;
  sizes?: string;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const total = media.length;

  useEffect(() => {
    const el = track.current;
    if (!el || total < 2) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
        setIndex((current) => (current === next ? current : Math.min(total - 1, Math.max(0, next))));
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => { el.removeEventListener("scroll", onScroll); cancelAnimationFrame(frame); };
  }, [total]);

  const go = useCallback((to: number) => {
    const el = track.current;
    if (!el) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: to * el.clientWidth, behavior: reduce ? "auto" : "smooth" });
  }, []);

  if (total === 0) return null;
  if (total === 1) {
    return (
      <div className={`relative rounded-xl overflow-hidden ${singleClassName} ${className}`}>
        <Slide item={media[0]} index={0} total={1} priority={false} sizes={sizes} />
      </div>
    );
  }

  return (
    <div className={className}>
      <div
        className={`group relative rounded-xl overflow-hidden ${multiClassName}`}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${total} photos`}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); go(Math.min(total - 1, index + 1)); }
          if (e.key === "ArrowLeft") { e.preventDefault(); go(Math.max(0, index - 1)); }
        }}
      >
        <div
          ref={track}
          tabIndex={0}
          className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden outline-none"
        >
          {media.map((item, i) => (
            <div key={`${item.url}-${i}`} className="relative h-full w-full flex-none snap-center snap-always" aria-hidden={i !== index}>
              <Slide item={item} index={i} total={total} priority={false} sizes={sizes} />
            </div>
          ))}
        </div>
        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-black/60 px-2.5 py-1 text-[12px] font-bold text-white tabular-nums backdrop-blur-sm" aria-live="polite">
          {index + 1} / {total}
        </span>
        {index > 0 && (
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label="Previous photo"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 hidden md:grid h-9 w-9 place-items-center rounded-full bg-white/95 text-foreground shadow-md opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}
        {index < total - 1 && (
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label="Next photo"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 hidden md:grid h-9 w-9 place-items-center rounded-full bg-white/95 text-foreground shadow-md opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>
      <div className="mt-2 flex justify-center gap-1.5" aria-hidden>
        {media.map((item, i) => (
          <span
            key={`${item.url}-dot-${i}`}
            className={`h-1.5 rounded-full transition-all duration-200 ${i === index ? "w-[18px] bg-accent-strong" : "w-1.5 bg-border-strong"}`}
          />
        ))}
      </div>
    </div>
  );
}

export const PostMediaCarousel = memo(PostMediaCarouselInner);

/** Small tag on posts only Circle members can see. */
export const CircleOnlyBadge = memo(function CircleOnlyBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Only Circle members can see this post"
      className={`inline-flex items-center gap-1 h-5 px-2 rounded-full bg-accent-tint text-accent-on-tint text-[11px] font-bold align-middle ${className}`}
    >
      <Users className="h-3 w-3" aria-hidden />
      Circle
    </span>
  );
});
