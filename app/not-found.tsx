import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-raised px-4 py-8 text-foreground">
      <section className="w-full max-w-md rounded-2xl border border-border bg-background p-6 text-center shadow-sm sm:p-8">
        <p className="text-sm font-semibold tracking-widest text-accent">404</p>
        <h1 className="mt-2 text-lg font-semibold">Page not found</h1>
        <p className="mt-2 text-sm text-muted">This page may have moved, or the address may be incorrect.</p>
        <Link href="/" className="mt-6 inline-flex rounded-lg bg-accent-strong px-4 py-2.5 text-sm font-semibold text-white hover:bg-accent-strong-hover">
          Go to home
        </Link>
      </section>
    </main>
  );
}
