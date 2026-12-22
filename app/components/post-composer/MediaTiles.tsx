"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Crop, Plus, RotateCw, X } from "lucide-react";
import { MAX_POST_MEDIA } from "./editor-utils";

export type ComposerMedia = {
  key: string;
  /** The uploaded address; null while uploading or after a failed upload. */
  url: string | null;
  /** What the tile shows: a local preview while uploading, then the uploaded address. */
  preview: string;
  kind: "image" | "video";
  progress: number;
  failed?: boolean;
  /** Kept for images picked in this session, so they can be cropped again. */
  file?: File;
};

type Props = {
  items: ComposerMedia[];
  onRemove: (key: string) => void;
  onMove: (from: number, to: number) => void;
  onAdd: () => void;
  onEdit: (key: string) => void;
  onRetry: (key: string) => void;
};

const GAP = 10;

function Thumb({ item, className }: { item: ComposerMedia; className: string }) {
  return item.kind === "video"
    ? <video src={item.preview} muted playsInline preload="metadata" className={className} />
    : <img src={item.preview} alt="" draggable={false} className={className} />;
}

function Progress({ value }: { value: number }) {
  const c = 2 * Math.PI * 22;
  return (
    <div className="absolute inset-0 grid place-items-center bg-black/45 text-[13px] font-extrabold text-white" aria-label={`Uploading, ${value}%`}>
      <svg viewBox="0 0 52 52" className="absolute h-[52px] w-[52px] -rotate-90" aria-hidden>
        <circle cx="26" cy="26" r="22" stroke="rgba(255,255,255,.3)" strokeWidth="4" fill="none" />
        <circle cx="26" cy="26" r="22" stroke="#fff" strokeWidth="4" fill="none" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} strokeLinecap="round" style={{ transition: "stroke-dashoffset .2s linear" }} />
      </svg>
      {value}%
    </div>
  );
}

function MediaTilesInner({ items, onRemove, onMove, onAdd, onEdit, onRetry }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const drag = useRef<{ key: string; startX: number; base: number; at: number; width: number; pointerId: number; live: boolean; timer: number } | null>(null);
  const [dragging, setDragging] = useState<{ key: string; dx: number } | null>(null);

  const multi = items.length > 1;
  // While a finger drags a tile, the row must not scroll (needs a non-passive listener).
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const stop = (e: TouchEvent) => { if (drag.current?.live) e.preventDefault(); };
    el.addEventListener("touchmove", stop, { passive: false });
    return () => el.removeEventListener("touchmove", stop);
  }, [multi]);

  const uploading = items.filter((m) => !m.url && !m.failed).length;
  const failed = items.filter((m) => m.failed).length;
  const meta = (
    <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
      <b className="font-bold text-muted-strong">{items.length} of {MAX_POST_MEDIA}</b>
      {uploading > 0 && <span>· Uploading {uploading}…</span>}
      {failed > 0 && <span className="font-semibold text-accent-strong">· {failed} didn&apos;t upload</span>}
      <span>· {items.length === 1 ? "Add more to make a swipeable post" : "Drag to reorder, the first is the cover"}</span>
    </p>
  );

  if (items.length === 1) {
    const item = items[0];
    return (
      <div className="mt-3.5">
        <div className="relative overflow-hidden rounded-[14px] bg-card">
          <Thumb item={item} className="block h-[300px] w-full object-cover max-md:h-[240px]" />
          {!item.url && !item.failed && <Progress value={item.progress} />}
          <div className="absolute right-2.5 top-2.5 flex gap-2">
            {item.file && item.kind === "image" && item.url && (
              <button type="button" onClick={() => onEdit(item.key)} className="flex h-8 items-center gap-1.5 rounded-full bg-black/60 px-2.5 text-[13px] font-bold text-white backdrop-blur-sm hover:bg-black/70">
                <Crop className="h-4 w-4" aria-hidden /> Edit
              </button>
            )}
            {item.failed && (
              <button type="button" onClick={() => onRetry(item.key)} className="flex h-8 items-center gap-1.5 rounded-full bg-black/60 px-2.5 text-[13px] font-bold text-white backdrop-blur-sm">
                <RotateCw className="h-4 w-4" aria-hidden /> Retry
              </button>
            )}
            <button type="button" onClick={() => onRemove(item.key)} aria-label="Remove photo" className="grid h-8 w-8 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm hover:bg-black/70">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        {meta}
      </div>
    );
  }

  const begin = (e: React.PointerEvent, key: string, index: number) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const el = e.currentTarget as HTMLElement;
    const width = el.getBoundingClientRect().width + GAP;
    const state = { key, startX: e.clientX, base: index, at: index, width, pointerId: e.pointerId, live: e.pointerType === "mouse", timer: 0 };
    if (e.pointerType !== "mouse") {
      // A short press, like the photo apps, so a swipe still scrolls the row.
      state.timer = window.setTimeout(() => {
        if (drag.current === state) { state.live = true; setDragging({ key, dx: 0 }); navigator.vibrate?.(8); }
      }, 220);
    }
    drag.current = state;
    el.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    if (!d.live) {
      if (e.pointerType !== "mouse") { if (Math.abs(dx) > 8) { clearTimeout(d.timer); drag.current = null; } return; }
      if (Math.abs(dx) < 6) return;
      d.live = true;
    }
    const target = Math.max(0, Math.min(items.length - 1, d.base + Math.round(dx / d.width)));
    if (target !== d.at) { onMove(d.at, target); d.at = target; }
    setDragging({ key: d.key, dx: dx - (d.at - d.base) * d.width });
  };
  const end = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    clearTimeout(d.timer);
    drag.current = null;
    setDragging(null);
  };

  return (
    <div className="mt-3.5">
      <div ref={strip} className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:thin]" role="list" aria-label="Photos in this post">
        {items.map((item, i) => {
          const isDragged = dragging?.key === item.key;
          return (
            <div
              key={item.key}
              role="listitem"
              tabIndex={0}
              aria-label={`${item.kind === "video" ? "Video" : "Photo"} ${i + 1} of ${items.length}${i === 0 ? ", cover" : ""}. Alt and arrow keys move it.`}
              onKeyDown={(e) => {
                if (!e.altKey) return;
                if (e.key === "ArrowLeft" && i > 0) { e.preventDefault(); onMove(i, i - 1); }
                if (e.key === "ArrowRight" && i < items.length - 1) { e.preventDefault(); onMove(i, i + 1); }
              }}
              onPointerDown={(e) => begin(e, item.key, i)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={`relative h-32 w-32 flex-none select-none overflow-hidden rounded-xl bg-card outline-none focus-visible:ring-2 focus-visible:ring-accent-strong max-md:h-28 max-md:w-28 ${isDragged ? "z-10 cursor-grabbing shadow-[0_12px_24px_rgba(0,0,0,0.25)] ring-2 ring-accent-strong" : "cursor-grab transition-transform duration-150"}`}
              style={isDragged ? { transform: `translateX(${dragging!.dx}px) rotate(-2deg) translateY(-4px)` } : undefined}
            >
              <Thumb item={item} className="pointer-events-none h-full w-full object-cover" />
              {!item.url && !item.failed && <Progress value={item.progress} />}
              {item.failed && (
                <button type="button" onClick={() => onRetry(item.key)} className="absolute inset-0 grid place-items-center bg-black/55 text-[12.5px] font-extrabold text-white">
                  <span className="flex flex-col items-center gap-1"><RotateCw className="h-5 w-5" aria-hidden />Retry</span>
                </button>
              )}
              {i === 0
                ? <span className="absolute bottom-1.5 left-1.5 flex h-[22px] items-center rounded-full bg-white/95 px-2 text-[11.5px] font-extrabold text-foreground">Cover</span>
                : <span className="absolute left-1.5 top-1.5 grid h-[22px] w-[22px] place-items-center rounded-full bg-black/55 text-[12px] font-bold text-white">{i + 1}</span>}
              {(item.url || item.failed) && (
                <button type="button" onClick={() => onRemove(item.key)} aria-label={`Remove photo ${i + 1}`} className="absolute right-1.5 top-1.5 grid h-[26px] w-[26px] place-items-center rounded-full bg-black/60 text-white hover:bg-black/75">
                  <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              )}
              {!item.url && !item.failed && (
                <button type="button" onClick={() => onRemove(item.key)} aria-label={`Cancel upload ${i + 1}`} className="absolute right-1.5 top-1.5 z-[1] grid h-[26px] w-[26px] place-items-center rounded-full bg-black/60 text-white">
                  <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                </button>
              )}
            </div>
          );
        })}
        {items.length < MAX_POST_MEDIA && (
          <button type="button" onClick={onAdd} className="flex h-32 w-32 flex-none flex-col items-center justify-center gap-1.5 rounded-xl border-[1.5px] border-dashed border-border-strong bg-surface-raised text-[13px] font-bold text-muted-strong hover:border-muted max-md:h-28 max-md:w-28">
            <Plus className="h-5 w-5" aria-hidden /> Add
          </button>
        )}
      </div>
      {meta}
    </div>
  );
}

export const MediaTiles = memo(MediaTilesInner);
