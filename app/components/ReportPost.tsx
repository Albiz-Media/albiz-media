"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Flag } from "lucide-react";
import { REPORT_REASONS } from "@/lib/report-reasons";

const OPEN_EVENT = "albiz-report-post";

/** The "Report" entry of a post's menu. Hidden from visitors and from the author. */
export function ReportMenuItem({ postId, authorId, className, onSelect }: {
  postId: number;
  authorId?: number;
  className: string;
  onSelect: () => void;
}) {
  const { data: session } = useSession();
  const me = Number((session?.user as { id?: string | number } | undefined)?.id);
  if (!me || me === authorId) return null;
  return (
    <button
      type="button"
      className={className}
      onClick={e => {
        e.stopPropagation();
        onSelect();
        window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: postId }));
      }}
    >
      <Flag className="w-3.5 h-3.5" /> Report
    </button>
  );
}

/** One dialog for the whole page; menus open it, so closing a menu does not close it. */
export function ReportPostDialog() {
  const [postId, setPostId] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [state, setState] = useState<"editing" | "sending" | "sent">("editing");
  const [error, setError] = useState("");

  useEffect(() => {
    const open = (e: Event) => {
      setPostId((e as CustomEvent<number>).detail);
      setReason(""); setDetails(""); setError(""); setState("editing");
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  if (postId === null) return null;
  const close = () => setPostId(null);

  const send = async () => {
    setState("sending"); setError("");
    try {
      const res = await fetch(`/api/posts/${postId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason, description: details }),
      });
      if (res.ok) { setState("sent"); return; }
      const body = await res.json().catch(() => null);
      setError(body?.error || "Could not send the report. Try again.");
    } catch {
      setError("Could not send the report. Check your connection.");
    }
    setState("editing");
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" onClick={e => e.stopPropagation()}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={close} />
      <div role="dialog" aria-modal="true" aria-label="Report post" className="relative w-full max-w-sm max-h-[90dvh] overflow-y-auto rounded-2xl bg-background border border-border p-5 shadow-xl">
        {state === "sent" ? (
          <div className="text-center">
            <h2 className="text-lg font-bold text-foreground mb-2">Thanks for reporting</h2>
            <p className="text-sm text-muted mb-5">Our team will review this post.</p>
            <button type="button" onClick={close} className="px-5 py-2 rounded-full bg-accent-strong text-white text-sm font-medium">Done</button>
          </div>
        ) : (
          <>
            <h2 className="text-lg font-bold text-foreground mb-1">Report post</h2>
            <p className="text-sm text-muted mb-3">Why are you reporting it?</p>
            <div className="space-y-1 mb-3">
              {REPORT_REASONS.map(option => (
                <label key={option} className="flex items-center gap-2.5 py-1.5 text-sm text-foreground cursor-pointer">
                  <input type="radio" name="report-reason" checked={reason === option} onChange={() => setReason(option)} />
                  {option}
                </label>
              ))}
            </div>
            <textarea
              value={details}
              onChange={e => setDetails(e.target.value)}
              maxLength={500}
              rows={2}
              aria-label="More details"
              placeholder="More details (optional)"
              className="w-full rounded-xl border border-border bg-transparent px-3 py-2 text-sm text-foreground mb-3"
            />
            {error && <p role="alert" className="text-sm text-accent mb-3">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={close} className="px-4 py-2 rounded-full border border-border text-sm text-muted-strong">Cancel</button>
              <button type="button" onClick={send} disabled={!reason || state === "sending"} className="px-4 py-2 rounded-full bg-accent-strong text-white text-sm font-medium disabled:opacity-50">
                {state === "sending" ? "Sending…" : "Send report"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
