import { Loader2 } from "lucide-react";

export default function Loading() {
  return (
    <main
      className="flex min-h-dvh items-center justify-center bg-surface-raised px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 rounded-xl border border-border bg-background px-5 py-4 text-sm text-muted-strong shadow-sm">
        <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />
        <span>Loading page…</span>
      </div>
      <span className="sr-only">Please wait while the page loads.</span>
    </main>
  );
}
