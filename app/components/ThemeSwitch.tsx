"use client";

import { useCallback, useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { haptic } from "@/app/lib/capacitor";
import { applyTheme, type Theme } from "@/app/lib/theme";

// A binary dark-mode switch for the always-visible chrome (mobile header and
// desktop rail). It is deliberately NOT a replacement for ThemeToggle in
// Settings: that control also offers "System", which a two-state switch cannot
// express, so both exist and share one source of truth.
//
// Mechanism is identical to ThemeToggle: the server writes `data-theme` on
// <html> from the `albiz-theme` cookie (app/layout.tsx), so this only has to
// agree with what is already rendered — read the attribute, write the cookie
// for the next request, flip the attribute for an instant change.

function readAttr(): Theme {
  if (typeof document === "undefined") return "light";
  const value = document.documentElement.dataset.theme;
  return value === "dark" || value === "system" ? value : "light";
}

function prefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

// "system" is only dark when the OS says so, which is why the switch cannot
// just read the attribute and compare it to "dark".
function isDarkNow(): boolean {
  const theme = readAttr();
  return theme === "dark" || (theme === "system" && prefersDark());
}

export function ThemeSwitch({
  showLabel = false,
  labelClassName = "",
  className = "",
  iconOnly = false,
}: {
  showLabel?: boolean;
  labelClassName?: string;
  className?: string;
  // Compact square icon button instead of the pill switch — for chrome like
  // a top bar where a full track/knob control would be too wide. Same
  // underlying state/toggle as the pill variant below, just a different
  // render, so both stay in sync via the same data-theme observer.
  iconOnly?: boolean;
}) {
  // Starts false (light) to match what the server renders when no cookie is
  // set, then syncs on mount. Guessing differently would cause a hydration
  // mismatch on the very control meant to prevent a flash.
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(isDarkNow());

    // Stay in step with the Settings control rather than holding a competing
    // copy of the truth: it writes the same attribute, so observing it keeps
    // both in agreement without either knowing about the other.
    const observer = new MutationObserver(() => setDark(isDarkNow()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    // While "system" is the active choice, the effective theme can change
    // without anything in the app doing a thing.
    const query =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const onSchemeChange = () => {
      if (readAttr() === "system") setDark(prefersDark());
    };
    query?.addEventListener?.("change", onSchemeChange);

    return () => {
      observer.disconnect();
      query?.removeEventListener?.("change", onSchemeChange);
    };
  }, []);

  const toggle = useCallback(() => {
    // Read the live value rather than the state so a tap is correct even if
    // the theme changed elsewhere since the last render.
    const next: Theme = isDarkNow() ? "light" : "dark";
    setDark(next === "dark");
    applyTheme(next);
    haptic.light();
  }, []);

  if (iconOnly) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Toggle dark mode"
        onClick={toggle}
        className={`min-touch-target flex items-center justify-center w-9 h-9 rounded-lg text-muted-strong hover:text-foreground hover:bg-card transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${className}`}
      >
        {dark ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
      </button>
    );
  }

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      {showLabel && (
        <span className={`text-sm font-medium text-foreground ${labelClassName}`}>
          Dark mode
        </span>
      )}
      <button
        type="button"
        role="switch"
        aria-checked={dark}
        aria-label="Dark mode"
        onClick={toggle}
        // min-touch-target expands the tap area with a ::after pseudo-element,
        // so the switch keeps its 44x24 shape while still being comfortably
        // tappable in the mobile header.
        className={`min-touch-target relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background ${
          dark
            ? "bg-accent-strong border-accent-strong"
            : "bg-subtle border-border-strong"
        }`}
      >
        <span
          className={`pointer-events-none flex h-5 w-5 items-center justify-center rounded-full bg-background shadow-sm transition-transform duration-200 ${
            dark ? "translate-x-[22px]" : "translate-x-[2px]"
          }`}
        >
          {dark ? (
            <Moon className="w-3 h-3 text-accent-strong" strokeWidth={2.5} />
          ) : (
            <Sun className="w-3 h-3 text-muted-strong" strokeWidth={2.5} />
          )}
        </span>
      </button>
    </div>
  );
}
