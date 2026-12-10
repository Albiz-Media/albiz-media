// Shared theme-switching logic for ThemeToggle (Settings) and ThemeSwitch
// (header/rail) — both write the same `data-theme` attribute + cookie, so
// the mechanism lives in one place instead of being duplicated.

export type Theme = "light" | "dark" | "system";

const SUPPRESS_CLASS = "theme-transitioning";

/**
 * Applies a theme change instantly instead of letting it crossfade. Nearly
 * every interactive element in the app uses `transition-colors` for its own
 * hover/focus states, so flipping `data-theme` — which changes dozens of CSS
 * variables on <html> at once — made the whole page visibly animate through
 * mismatched in-between colors for ~150-200ms (e.g. a muddy intermediate
 * tint on cards mid-switch). Adding a class that forces `transition: none`
 * on everything for one paint, then removing it, makes the switch instant
 * while leaving every other transition in the app untouched.
 */
export function applyTheme(next: Theme) {
  const root = document.documentElement;

  root.classList.add(SUPPRESS_CLASS);
  root.dataset.theme = next;
  // One year, path-wide, readable by the server on the next request.
  // Not HttpOnly on purpose: this has to be written from the client.
  document.cookie = `albiz-theme=${next}; path=/; max-age=31536000; samesite=lax`;

  // Two frames: the first lets the attribute change actually paint with
  // transitions suppressed; the second removes the suppression only after
  // that paint has happened, so normal hover/focus transitions resume
  // cleanly right after instead of racing the theme switch itself.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      root.classList.remove(SUPPRESS_CLASS);
    });
  });
}
