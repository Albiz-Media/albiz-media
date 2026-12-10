"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";

export const CIRCLE_REQUESTED_EVENT = "albiz-circle-requested";

type Status = { role: string; pending: boolean } | null;

// Several prompts can be on screen at once; they share one request
let loading: Promise<Status> | null = null;
let refreshing: Promise<unknown> | null = null;

function loadStatus(): Promise<Status> {
  loading ??= fetch("/api/circle-upgrade/status", { cache: "no-store" })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null)
    .finally(() => { loading = null; });
  return loading;
}

// Last answer per member, so a page opened later does not flash the prompt first
const known = new Map<string, boolean>();

export type CircleRequest = "checking" | "pending" | "none";

/**
 * Whether the signed-in member's Circle request is waiting for review. If it was
 * approved since they signed in, their session is refreshed so Circle features
 * appear without signing in again.
 */
export function useCircleRequest(): CircleRequest {
  const { data: session, update } = useSession();
  const user = session?.user as { id?: string | number; role?: string } | undefined;
  const role = user?.role;
  const member = String(user?.id ?? "");
  const [pending, setPending] = useState(() => known.get(member));

  useEffect(() => {
    if (role !== "NORMAL") return;
    let active = true;
    const check = () => loadStatus().then(status => {
      if (!active) return;
      // If the check fails, offer the upgrade as before
      if (!status) { setPending(previous => previous ?? false); return; }
      known.set(member, status.pending);
      setPending(status.pending);
      // Passing a value makes the server re-read the role
      if (status.role !== "NORMAL") refreshing ??= update({}).finally(() => { refreshing = null; });
    });
    const submitted = () => { loading = null; check(); };
    check();
    window.addEventListener(CIRCLE_REQUESTED_EVENT, submitted);
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener(CIRCLE_REQUESTED_EVENT, submitted);
      window.removeEventListener("focus", check);
    };
  }, [role, member, update]);

  if (role !== "NORMAL") return "none";
  if (pending === undefined) return "checking";
  return pending ? "pending" : "none";
}

/** Shows the upgrade button given as children, unless the member has already applied. */
export function UpgradeUnlessPending({ children }: { children: ReactNode }) {
  const request = useCircleRequest();
  // Held in place but unseen until we know, so a member who has applied never sees it flash
  if (request === "checking") return <div className="invisible">{children}</div>;
  if (request === "pending") {
    return (
      <p role="status" className="inline-block px-4 py-2 rounded-xl border border-border text-xs font-medium text-muted-strong text-center">
        Circle request under review
      </p>
    );
  }
  return <>{children}</>;
}
