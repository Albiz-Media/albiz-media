"use client";

import type { CSSProperties } from "react";
import { Toaster } from "sonner";

// The message cards of the website (success and failure). They are opened with
// showToast() in app/lib/capacitor.ts; this only sets how they look. Colours
// come from the theme tokens, so light and dark both follow the app.

const Dot = ({ className, children }: { className: string; children: React.ReactNode }) => (
  <span aria-hidden="true" className={`flex size-6 items-center justify-center rounded-full text-white ${className}`}>
    <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  </span>
);

const ICONS = {
  success: (
    <Dot className="bg-success-dot">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Dot>
  ),
  error: (
    <Dot className="bg-accent-strong">
      <path d="M6 6l12 12M18 6L6 18" />
    </Dot>
  ),
};

const VARS = {
  "--normal-bg": "var(--surface-raised)",
  "--normal-border": "var(--border)",
  "--normal-text": "var(--foreground)",
  "--border-radius": "16px",
} as CSSProperties;

export function AppToaster() {
  return (
    <Toaster
      position="bottom-center"
      closeButton
      icons={ICONS}
      style={VARS}
      offset={{ bottom: "calc(24px + env(safe-area-inset-bottom))" }}
      mobileOffset={{ bottom: "calc(16px + env(safe-area-inset-bottom))", left: 16, right: 16 }}
      toastOptions={{
        classNames: {
          toast: "shadow-[0_8px_30px_rgba(0,0,0,0.12)]! items-start! gap-3! px-4! py-3.5!",
          icon: "mt-px! mr-0!",
          title: "text-[15px]! font-semibold! text-foreground!",
          description: "text-sm! text-muted!",
          closeButton:
            "left-auto! right-3! top-3! transform-none! size-6! border-0! bg-transparent! text-muted! hover:bg-card!",
        },
      }}
    />
  );
}
