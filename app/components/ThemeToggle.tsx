"use client";

import { useEffect, useState } from "react";
import { Sun, Moon, Monitor } from "lucide-react";
import { applyTheme, type Theme } from "@/app/lib/theme";

// UX-22. The server writes `data-theme` on <html> from the `albiz-theme`
// cookie, so this control only has to agree with what is already rendered:
// it reads the attribute rather than holding its own source of truth, writes
// the cookie for future requests, and flips the attribute so the change is
// instant without a reload.

const OPTIONS: { value: Theme; label: string; icon: typeof Sun; hint: string }[] = [
  { value: "light", label: "Light", icon: Sun, hint: "Always light" },
  { value: "dark", label: "Dark", icon: Moon, hint: "Always dark" },
  { value: "system", label: "System", icon: Monitor, hint: "Match your device" },
];

function readTheme(): Theme {
  if (typeof document === "undefined") return "light";
  const value = document.documentElement.dataset.theme;
  return value === "dark" || value === "system" ? value : "light";
}

export function ThemeToggle() {
  // Starts as "light" to match what the server renders when no cookie is set,
  // then syncs on mount. Guessing differently here would cause a hydration
  // mismatch on the very element meant to prevent a flash.
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    setTheme(readTheme());

    // There is a second writer now — ThemeSwitch in the mobile header and the
    // desktop rail — so follow the attribute instead of reading it once on
    // mount. Without this, flipping the switch while this tab is open would
    // leave the selected card showing a stale choice.
    const observer = new MutationObserver(() => setTheme(readTheme()));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    return () => observer.disconnect();
  }, []);

  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Appearance</h3>
        <p className="text-xs text-muted mt-0.5">
          Choose how Albiz looks. Dark mode is new — a few surfaces are still being brought over.
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="Theme"
        className="grid grid-cols-3 gap-3"
      >
        {OPTIONS.map(option => {
          const selected = theme === option.value;
          const Icon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => choose(option.value)}
              className={`flex flex-col items-center gap-2 rounded-xl border px-3 py-4 transition-colors active:scale-[0.98] ${
                selected
                  ? "border-accent-strong bg-accent-strong/10 text-foreground"
                  : "border-border bg-surface-raised text-muted-strong hover:border-border-strong hover:text-foreground"
              }`}
            >
              <Icon className={`w-5 h-5 ${selected ? "text-accent" : "text-muted"}`} />
              <span className="text-sm font-semibold">{option.label}</span>
              <span className="text-[11px] text-muted leading-tight text-center">{option.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
