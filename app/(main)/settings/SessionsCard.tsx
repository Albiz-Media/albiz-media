"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Loader2, Monitor, Smartphone } from "lucide-react";
import { StatusChip } from "@/app/components/StatusChip";
import { showToast } from "@/app/lib/capacitor";

type ActiveSession = {
  id: string;
  current: boolean;
  platform: "web" | "ios" | "android";
  browser: string | null;
  os: string | null;
  deviceModel: string | null;
  appVersion: string | null;
  lastActiveAt: string;
};

const title = (s: ActiveSession) =>
  s.platform === "web"
    ? `${s.browser ?? "Browser"} on ${s.os ?? "an unknown system"}`
    : `${s.deviceModel ?? (s.platform === "ios" ? "iPhone" : "Android phone")} · Albiz app${s.appVersion ? ` ${s.appVersion}` : ""}`;

function ago(iso: string): string {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 2) return "Last active just now";
  if (minutes < 60) return `Last active ${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `Last active ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  return `Last active ${Math.round(hours / 24)} days ago`;
}

/** Settings → Security: the devices that are signed in, and a way to sign them out. */
export function SessionsCard() {
  const { update } = useSession();
  const [sessions, setSessions] = useState<ActiveSession[] | null>(null);
  const [asking, setAsking] = useState<ActiveSession | "all" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/account/sessions", { cache: "no-store" });
      setSessions(response.ok ? await response.json() : []);
    } catch {
      setSessions([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const confirm = async () => {
    if (!asking) return;
    setBusy(true);
    try {
      if (asking === "all") {
        const response = await fetch("/api/account/sessions/revoke-others", { method: "POST" });
        if (!response.ok) throw new Error();
        const { keptCurrent } = await response.json();
        if (keptCurrent) await update(); // takes over the new session version, so this browser stays signed in
        else window.location.assign("/?auth=login"); // an old sign-in with no record cannot be kept
        showToast("Signed out of all other devices");
      } else {
        const response = await fetch(`/api/account/sessions/${asking.id}`, { method: "DELETE" });
        if (!response.ok && response.status !== 404) throw new Error();
        showToast(`${title(asking)} signed out`);
      }
      setAsking(null);
      await load();
    } catch {
      showToast("Could not sign out", { description: "Please try again." });
    } finally {
      setBusy(false);
    }
  };

  const others = (sessions ?? []).filter((s) => !s.current);

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="px-4 py-3 border-b border-border">
        <div className="flex items-center gap-2">
          <Monitor className="w-4 h-4 text-muted" />
          <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Active sessions</p>
        </div>
      </div>

      {sessions === null ? (
        <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
      ) : (
        <>
          <ul>
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-3 border-b border-border last:border-b-0">
                {s.platform === "web" ? <Monitor className="w-5 h-5 text-muted flex-shrink-0" /> : <Smartphone className="w-5 h-5 text-muted flex-shrink-0" />}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{title(s)}</p>
                  <p className="text-xs text-muted mt-0.5">{s.current ? "Active now" : ago(s.lastActiveAt)}</p>
                </div>
                {s.current ? (
                  <StatusChip>This device</StatusChip>
                ) : (
                  <button
                    onClick={() => setAsking(s)}
                    className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-strong hover:bg-surface-raised transition-colors flex-shrink-0"
                  >
                    Sign out
                  </button>
                )}
              </li>
            ))}
            {sessions.length === 0 && <li className="px-4 py-4 text-sm text-muted">No other devices are listed.</li>}
          </ul>
          <div className="px-4 py-3 border-t border-border text-center">
            <button onClick={() => setAsking("all")} className="text-xs font-medium text-accent hover:underline">
              Sign out of all other devices
            </button>
            {others.length === 0 && (
              <p className="text-xs text-muted mt-1">This also ends older sign-ins that are not listed.</p>
            )}
          </div>
        </>
      )}

      {asking && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && setAsking(null)} />
          <div className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden">
            <div className="px-6 pt-6 pb-4">
              <h2 className="text-xl font-bold text-foreground mb-2">
                {asking === "all" ? "Sign out of all other devices?" : `Sign out ${title(asking)}?`}
              </h2>
              <p className="text-sm text-muted">
                {asking === "all" ? "Every other device will need to sign in again." : "That device will need to sign in again."}
              </p>
            </div>
            <div className="px-6 py-4 bg-surface-raised flex gap-3">
              <button
                onClick={() => setAsking(null)}
                disabled={busy}
                className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-card transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                onClick={confirm}
                disabled={busy}
                className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
