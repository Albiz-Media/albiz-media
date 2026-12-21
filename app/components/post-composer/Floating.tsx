"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

/**
 * One layer for every pop-up inside the composer (audience menu, emoji, link box).
 *
 * Pop-ups used to be `position: absolute` children of the composer, so the composer's own
 * scroll area and rounded card clipped them (the audience menu showed one row and the rest
 * was cut off). This layer renders into <body> instead, so nothing can clip it, and then:
 *  - opens on the preferred side and flips to the other side when that one has more room,
 *  - slides sideways to stay 12 px inside the window, and scrolls inside itself only when
 *    neither side has room,
 *  - follows its button when the composer scrolls or the window resizes, by writing the
 *    position straight to the element (no React state, so nothing re-renders while scrolling),
 *  - becomes a bottom sheet on phone-sized screens when `sheetOnPhone` is set,
 *  - closes on Escape (without also closing the composer) and on a tap outside,
 *  - animates in and out, and skips the motion when the user asked for reduced motion.
 */

const GAP = 6;
const MARGIN = 12;

const phoneQuery = "(max-width: 767px)";
function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(phoneQuery);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
export function useIsPhone() {
  return useSyncExternalStore(subscribePhone, () => window.matchMedia(phoneQuery).matches, () => false);
}

export type Side = "top" | "bottom";

/** Pure placement maths, exported for tests. */
export function placePanel(
  anchor: { top: number; bottom: number; left: number; right: number; width: number },
  panel: { width: number; height: number },
  view: { width: number; height: number },
  prefer: Side,
  align: "start" | "end" | "stretch",
): { top: number; left: number; width: number | null; maxHeight: number; side: Side } {
  const below = view.height - anchor.bottom - GAP - MARGIN;
  const above = anchor.top - GAP - MARGIN;
  const first = prefer === "bottom" ? below : above;
  const second = prefer === "bottom" ? above : below;
  const side: Side = panel.height <= first || first >= second ? prefer : prefer === "bottom" ? "top" : "bottom";
  const room = Math.max(120, side === "bottom" ? below : above);
  const height = Math.min(panel.height, room);
  const top = side === "bottom" ? anchor.bottom + GAP : anchor.top - GAP - height;
  const width = align === "stretch" ? Math.min(anchor.width, view.width - MARGIN * 2) : Math.min(panel.width, view.width - MARGIN * 2);
  const wanted = align === "end" ? anchor.right - width : anchor.left;
  const left = Math.min(Math.max(wanted, MARGIN), view.width - width - MARGIN);
  return { top, left, width: align === "stretch" ? width : null, maxHeight: room, side };
}

type Props = {
  open: boolean;
  /** Why it closed: Escape, a tap outside, or the sheet's own button / the button scrolling away. */
  onClose: (reason: "escape" | "outside" | "other") => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  prefer?: Side;
  align?: "start" | "end" | "stretch";
  /** Phone-sized screens get a bottom sheet instead of a floating card. */
  sheetOnPhone?: boolean;
  /** Move keyboard focus into the pop-up when it opens (menus); off for pop-ups that must keep the editor focused (emoji). */
  takeFocus?: boolean;
  role?: "menu" | "dialog";
  label: string;
  /** Classes for the floating card (width, padding). The phone sheet is always full width. */
  className?: string;
  /** Rendered at the bottom of the phone sheet, e.g. a Done button. */
  sheetFooter?: (close: () => void) => React.ReactNode;
  children: React.ReactNode;
};

export function Floating({ open, onClose, anchorRef, prefer = "bottom", align = "start", sheetOnPhone = false, takeFocus = false, role = "dialog", label, className = "", sheetFooter, children }: Props) {
  const phone = useIsPhone();
  const asSheet = sheetOnPhone && phone;
  // Stay mounted for the closing animation.
  const [mounted, setMounted] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // React's "adjust state during render" pattern: no extra effect pass, no flash.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) { setMounted(true); setLeaving(false); } else if (mounted) setLeaving(true);
  }

  const reduce = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!leaving) return;
    const t = window.setTimeout(() => { setMounted(false); setLeaving(false); }, reduce ? 0 : 160);
    return () => window.clearTimeout(t);
  }, [leaving, reduce]);

  const position = useCallback(() => {
    const el = panel.current;
    const a = anchorRef.current;
    if (!el || !a || asSheet) return;
    const r = a.getBoundingClientRect();
    const vv = window.visualViewport;
    const view = { width: vv?.width ?? window.innerWidth, height: vv?.height ?? window.innerHeight };
    // The button scrolled out of sight inside the composer: close rather than float over nothing.
    if (r.bottom < 0 || r.top > view.height) { closeRef.current("other"); return; }
    el.style.maxHeight = "none";
    const natural = { width: el.offsetWidth, height: el.scrollHeight };
    const p = placePanel(r, natural, view, prefer, align);
    el.style.top = `${p.top}px`;
    el.style.left = `${p.left}px`;
    if (p.width != null) el.style.width = `${p.width}px`;
    el.style.maxHeight = `${p.maxHeight}px`;
    el.style.transformOrigin = p.side === "bottom" ? "top left" : "bottom left";
    el.dataset.side = p.side;
  }, [anchorRef, prefer, align, asSheet]);

  // Place before the first paint, then follow scrolling, resizing and content changes.
  useLayoutEffect(() => {
    if (!mounted || leaving) return;
    position();
    let frame = 0;
    const queue = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(position); };
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", queue, true);
    window.visualViewport?.addEventListener("resize", queue);
    const ro = new ResizeObserver(queue);
    if (panel.current) ro.observe(panel.current);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", queue);
      window.removeEventListener("scroll", queue, true);
      window.visualViewport?.removeEventListener("resize", queue);
      ro.disconnect();
    };
  }, [mounted, leaving, position]);

  // Escape and tap-outside. Escape is caught first so the composer underneath stays open.
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      const inside = panel.current?.contains(document.activeElement);
      closeRef.current("escape");
      if (inside) anchorRef.current?.focus({ preventScroll: true });
    };
    const outside = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchorRef.current?.contains(t)) return;
      closeRef.current("outside");
      // A tap outside the composer (its dark backdrop, the page) only closes this pop-up,
      // like a native menu: swallow the click that follows so the composer doesn't close too.
      if (!(t instanceof Element) || !t.closest('[role="dialog"], [role="alertdialog"]')) {
        const swallow = (ev: MouseEvent) => { ev.preventDefault(); ev.stopPropagation(); };
        document.addEventListener("click", swallow, { capture: true, once: true });
        window.setTimeout(() => document.removeEventListener("click", swallow, true), 600);
      }
    };
    document.addEventListener("keydown", esc, true);
    document.addEventListener("pointerdown", outside, true);
    return () => { document.removeEventListener("keydown", esc, true); document.removeEventListener("pointerdown", outside, true); };
  }, [open, anchorRef]);

  // Focus the chosen row (or the first one) for menus, without scrolling the page.
  useEffect(() => {
    if (!open || !takeFocus) return;
    const el = panel.current;
    const target = el?.querySelector<HTMLElement>('[aria-checked="true"], [role^="menuitem"], button, input');
    target?.focus({ preventScroll: true });
  }, [open, takeFocus]);

  if (!mounted || typeof document === "undefined") return null;

  const close = () => closeRef.current("other");

  if (asSheet) {
    return createPortal(
      <div className={`fixed inset-0 z-[260] ${leaving ? "pointer-events-none" : ""}`}>
        <div className={`absolute inset-0 bg-black/40 ${leaving ? "floating-fade-out" : "floating-fade-in"}`} onClick={() => closeRef.current("outside")} aria-hidden />
        <div
          ref={panel}
          role={role}
          aria-modal="true"
          aria-label={label}
          className={`absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-[22px] bg-background shadow-[0_-12px_40px_rgba(0,0,0,0.18)] ${leaving ? "floating-sheet-out" : "floating-sheet-in"}`}
        >
          <div className="flex flex-none justify-center pb-1 pt-2.5" aria-hidden><span className="h-[5px] w-10 rounded-full bg-border-strong" /></div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3">{children}</div>
          {sheetFooter && <div className="flex-none border-t border-subtle px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{sheetFooter(close)}</div>}
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      ref={panel}
      role={role}
      aria-label={label}
      style={{ position: "fixed", top: 0, left: 0 }}
      className={`z-[260] overflow-y-auto overscroll-contain rounded-2xl bg-background shadow-[0_16px_48px_rgba(0,0,0,0.22),0_0_0_1px_rgba(0,0,0,0.06)] ${leaving ? "pointer-events-none floating-pop-out" : "floating-pop-in"} ${className}`}
    >
      {children}
    </div>,
    document.body,
  );
}
