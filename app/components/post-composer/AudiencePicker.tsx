"use client";

import { memo, useCallback, useRef, useState } from "react";
import { Check, ChevronDown, Flag, Globe, Map as MapIcon, Users } from "lucide-react";
import { Floating } from "./Floating";

export type Visibility = "public" | "circle";
export type Scope = "GLOBAL" | "REGIONAL" | "LOCAL";

const WHO: Array<{ value: Visibility; label: string; sub: string; icon: typeof Globe }> = [
  { value: "public", label: "Everyone", sub: "Anyone on Albiz, and on your public page", icon: Globe },
  { value: "circle", label: "Circle members only", sub: "Only verified Circle members can see it", icon: Users },
];
const WHERE: Array<{ value: Scope; label: string; sub: string; icon: typeof Globe }> = [
  { value: "GLOBAL", label: "Everywhere", sub: "All countries", icon: Globe },
  { value: "REGIONAL", label: "My region", sub: "Nearby countries", icon: MapIcon },
  { value: "LOCAL", label: "My country", sub: "Your country only", icon: Flag },
];

const whoLabel = (v: Visibility) => (v === "circle" ? "Circle members" : "Everyone");
const whereLabel = (s: Scope) => WHERE.find((w) => w.value === s)!.label;

/** The pill under the author's name: who can see the post and where it is shown, in one menu. */
function AudiencePickerInner({ visibility, scope, onVisibility, onScope }: {
  visibility: Visibility;
  scope: Scope;
  onVisibility: (v: Visibility) => void;
  onScope: (s: Scope) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  // Up/Down/Home/End move between the rows, like a native menu.
  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
    if (!rows.length) return;
    e.preventDefault();
    const at = rows.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1
      : e.key === "ArrowDown" ? (at + 1) % rows.length : (at - 1 + rows.length) % rows.length;
    rows[next].focus();
  };

  const Icon = visibility === "circle" ? Users : Globe;
  const row = <T extends string>(opt: { value: T; label: string; sub: string; icon: typeof Globe }, selected: boolean, pick: (v: T) => void) => (
    <button
      key={opt.value}
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      onClick={() => pick(opt.value)}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-[background-color] duration-150 focus-visible:outline-offset-[-2px]! ${selected ? "bg-accent-tint" : "hover:bg-surface-raised focus-visible:bg-surface-raised"}`}
    >
      <span className={`grid h-9 w-9 flex-none place-items-center rounded-full ${selected ? "bg-background text-accent-strong" : "bg-card text-muted-strong"}`}>
        <opt.icon className="h-[18px] w-[18px]" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-bold leading-snug text-foreground">{opt.label}</span>
        <span className="block text-[12.5px] leading-snug text-muted">{opt.sub}</span>
      </span>
      <Check className={`h-5 w-5 flex-none text-accent-strong transition-opacity ${selected ? "opacity-100" : "opacity-0"}`} aria-hidden />
    </button>
  );
  const heading = (text: string) => (
    <p className="px-2.5 pb-1 pt-2 text-[11.5px] font-extrabold uppercase tracking-[.6px] text-muted">{text}</p>
  );

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`mt-1 inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border pl-[9px] pr-2 text-[13px] font-semibold transition-colors ${open ? "border-accent-strong bg-accent-tint text-accent-strong" : "border-border-strong text-muted-strong hover:bg-card"}`}
      >
        <Icon className="h-[15px] w-[15px] flex-none" aria-hidden />
        <span className="truncate">{whoLabel(visibility)} · {whereLabel(scope)}</span>
        <ChevronDown className={`h-[15px] w-[15px] flex-none transition-transform duration-200 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <Floating
        open={open}
        onClose={close}
        anchorRef={button}
        prefer="bottom"
        sheetOnPhone
        takeFocus
        role="menu"
        label="Post audience"
        className="w-[340px] p-1.5"
        sheetFooter={(done) => (
          <button type="button" onClick={done} className="h-12 w-full rounded-full bg-accent-strong text-[15.5px] font-extrabold text-white hover:bg-accent-strong-hover">Done</button>
        )}
      >
        <div onKeyDown={onMenuKey}>
          {heading("Who can see this")}
          {WHO.map((o) => row(o, visibility === o.value, onVisibility))}
          <div className="mx-2 my-1.5 h-px bg-subtle" />
          {heading("Where it\u2019s shown")}
          {WHERE.map((o) => row(o, scope === o.value, onScope))}
        </div>
      </Floating>
    </>
  );
}

export const AudiencePicker = memo(AudiencePickerInner);
