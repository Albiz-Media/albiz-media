/**
 * Repeats a refresh on a timer, but not while the tab is hidden, and runs it as
 * soon as the tab is shown again. The native app keeps polling, as chats do.
 */
import { isNative } from "@/app/lib/capacitor";

export function startVisiblePolling(refresh: () => void, intervalMs: number): () => void {
  const hidden = () => document.hidden && !isNative;
  const id = setInterval(() => {
    if (!hidden()) refresh();
  }, intervalMs);
  const onVisibilityChange = () => {
    if (!document.hidden && !isNative) refresh();
  };
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", onVisibilityChange);
  };
}
