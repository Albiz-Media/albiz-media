"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-raised px-4 py-8 text-foreground">
      <section className="w-full max-w-md rounded-2xl border border-border bg-background p-6 text-center shadow-sm sm:p-8" role="alert">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-[#fff0f0] text-[#c93434]" aria-hidden="true">!</div>
        <h1 className="text-lg font-semibold">This page couldn’t load</h1>
        <p className="mt-2 text-sm text-muted">Something went wrong while loading this page. You can try again or return to the home page.</p>
        {process.env.NODE_ENV === "development" && error.message && (
          <pre className="mt-4 max-h-36 overflow-auto rounded-lg bg-surface-raised p-3 text-left text-xs text-muted-strong whitespace-pre-wrap">{error.message}</pre>
        )}
        {error.digest && <p className="mt-3 text-xs text-muted">Error reference: {error.digest}</p>}
        <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
          <button onClick={reset} className="rounded-lg bg-accent-strong px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-strong-hover">Try again</button>
          <Link href="/" className="rounded-lg border border-border px-4 py-2.5 text-sm font-semibold text-muted-strong hover:bg-surface-raised">Go to home</Link>
        </div>
      </section>
    </main>
  );
}
