"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Avatar } from "@/app/components/Avatar";
import { PERSON_REPORT_LABELS, PERSON_REPORT_REASONS, type PersonReportReason } from "@/lib/report-reasons";

type Person = { id: number; name: string; handle: string; avatar?: string | null };

/**
 * "Report this account": the website's side of reporting a person (the app has the same reasons and
 * rules). Optionally also blocks them. Calls `onBlocked` when the block went through.
 */
export default function ReportPersonDialog({ person, open, onClose, onBlock }: {
  person: Person;
  open: boolean;
  onClose: () => void;
  /** Blocks the person; resolves when done. Left out when they're already blocked. */
  onBlock?: () => Promise<void>;
}) {
  const [reason, setReason] = useState<PersonReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [state, setState] = useState<"editing" | "sending" | "sent">("editing");
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setReason(null);
    setDetails("");
    setAlsoBlock(false);
    setState("editing");
    setBlocked(false);
    setError("");
  }, [open, person.id]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && state !== "sending") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, state, onClose]);

  if (!open) return null;

  const send = async () => {
    if (!reason || state === "sending") return;
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/user/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportedId: person.id, reason, description: details.trim() || undefined }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || "Couldn't send the report. Try again.");
        setState("editing");
        return;
      }
      if (alsoBlock && onBlock) {
        try { await onBlock(); setBlocked(true); } catch { /* the report went through; blocking can be retried from the menu */ }
      }
      setState("sent");
    } catch {
      setError("Couldn't send the report. Check your connection.");
      setState("editing");
    }
  };

  const busy = state === "sending";
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div role="dialog" aria-modal="true" aria-label="Report this account" className="relative w-full max-w-[420px] max-h-[90dvh] overflow-y-auto rounded-2xl bg-background border border-border p-5 shadow-xl">
        {state === "sent" ? (
          <div className="text-center py-2">
            <h2 className="text-lg font-bold text-foreground mb-2">Thanks for reporting</h2>
            <p className="text-sm text-muted mb-5">
              {`${blocked ? `You blocked @${person.handle}. ` : ""}The Albiz team will review the account. @${person.handle} won't know it was you.`}
            </p>
            <button type="button" onClick={onClose} autoFocus className="px-5 py-2 rounded-full bg-accent-strong text-white text-sm font-medium">Done</button>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-bold text-foreground">Report this account</h2>
            <div className="flex items-center gap-2.5 mt-2 mb-4 min-w-0">
              <Avatar src={person.avatar ?? undefined} name={person.name} alt={person.name} size={28} />
              <p className="text-sm text-muted truncate"><span className="font-semibold text-foreground">{person.name}</span> · @{person.handle}</p>
            </div>
            <fieldset disabled={busy} className="space-y-0.5 mb-3">
              <legend className="sr-only">What&apos;s wrong?</legend>
              {PERSON_REPORT_REASONS.map((value) => {
                const { label, hint } = PERSON_REPORT_LABELS[value];
                return (
                  <label key={value} className={`flex items-start gap-3 px-2 py-2 rounded-xl cursor-pointer transition-colors ${reason === value ? "bg-accent/5" : "hover:bg-surface-raised"}`}>
                    <input type="radio" name="report-person-reason" className="mt-1 accent-[#D12B2B]" checked={reason === value} onChange={() => setReason(value)} />
                    <span className="min-w-0">
                      <span className={`block text-sm text-foreground ${reason === value ? "font-semibold" : "font-medium"}`}>{label}</span>
                      {hint && <span className="block text-xs text-muted">{hint}</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              disabled={busy}
              maxLength={500}
              rows={2}
              aria-label="More details"
              placeholder="More details (optional)"
              className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-foreground mb-3 resize-none focus:outline-none focus:border-border-strong"
            />
            {onBlock && (
              <label className="flex items-start gap-2.5 mb-3 cursor-pointer">
                <input type="checkbox" className="mt-0.5 accent-[#D12B2B]" checked={alsoBlock} disabled={busy} onChange={(e) => setAlsoBlock(e.target.checked)} />
                <span className="text-sm text-foreground">
                  <span className="font-semibold">Also block @{person.handle}</span>
                  <span className="block text-xs text-muted">They can&apos;t see or follow you, and you won&apos;t see their posts.</span>
                </span>
              </label>
            )}
            <p className="text-xs text-muted mb-4">The Albiz team reviews every report. @{person.handle} won&apos;t know it was you.</p>
            {error && <p role="alert" className="text-sm text-accent mb-3">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 rounded-full border border-border text-sm text-muted-strong disabled:opacity-50">Cancel</button>
              <button type="button" onClick={send} disabled={!reason || busy} className="min-w-[124px] px-4 py-2 rounded-full bg-accent-strong text-white text-sm font-medium disabled:opacity-50 flex items-center justify-center gap-2">
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {busy ? "Sending…" : reason ? "Send report" : "Pick a reason"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
