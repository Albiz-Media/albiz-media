"use client";

import React, { memo, useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { AdminModal, UserAvatar } from "../admin-components";
import { useAdminSession } from "../admin-session";
import { PERSON_REPORT_LABELS, type PersonReportReason } from "@/lib/report-reasons";

const PAGE_SIZE = 15;

type Reporter = { id: number; name: string; handle: string; avatar: string | null };
type Report = { id: number; reason: string; description: string | null; updatedAt: string; status: string; reporter: Reporter; resolution: string | null };
type Card = {
  user: { id: number; name: string; handle: string; avatar: string | null; title: string; role: string; banned: boolean; joinedDate: string | null; followersCount: number } | null;
  reportCount: number;
  reasons: { reason: string; count: number }[];
  reports: Report[];
  latestReportedAt: string | null;
};

const labelOf = (reason: string) => PERSON_REPORT_LABELS[reason as PersonReportReason]?.label ?? reason;
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * Approvals → Flagged Content → People: reported accounts, one card per account. Its own component
 * so loading, paging and acting here never redraw the rest of the Approvals page.
 */
export default function ReportedPeople({ status, onPendingCount, onError }: {
  status: "PENDING" | "DISMISSED" | "ACTION_TAKEN";
  onPendingCount: (count: number) => void;
  onError: (message: string) => void;
}) {
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [banning, setBanning] = useState<{ card: Card; reason: string; submitting: boolean; error: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  useEffect(() => setPage(1), [status]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/user-reports?status=${status}&page=${page}&limit=${PAGE_SIZE}`);
      const data = await res.json();
      if (data.success) {
        setCards(data.data);
        setTotal(data.pagination.total);
        if (status === "PENDING") onPendingCount(data.pagination.total);
      }
    } catch {
      onError("Couldn't load reported accounts.");
    } finally {
      setLoading(false);
    }
  }, [status, page, onPendingCount, onError]);

  useEffect(() => { load(); }, [load]);

  const closeCard = (userId: number) => {
    setCards((prev) => prev.filter((c) => c.user?.id !== userId));
    setTotal((t) => Math.max(0, t - 1));
    if (status === "PENDING") onPendingCount(Math.max(0, total - 1));
  };

  const act = async (userId: number, action: "dismiss" | "ban", reason?: string) => {
    const res = await fetch("/api/admin/user-reports", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, action, reason: reason || undefined }),
    });
    if (res.ok) return null;
    const data = await res.json().catch(() => ({}));
    return (data as { error?: string }).error || "Something went wrong. Please try again.";
  };

  const dismiss = async (userId: number) => {
    setBusyId(userId);
    const error = await act(userId, "dismiss").catch(() => "Something went wrong. Please try again.");
    setBusyId(null);
    if (error) return onError(error);
    closeCard(userId);
  };

  const submitBan = async () => {
    if (!banning?.card.user) return;
    const userId = banning.card.user.id;
    setBanning((b) => b && { ...b, submitting: true, error: "" });
    const error = await act(userId, "ban", banning.reason.trim()).catch(() => "Something went wrong. Please try again.");
    if (error) return setBanning((b) => b && { ...b, submitting: false, error });
    setBanning(null);
    closeCard(userId);
  };

  const pages = Math.ceil(total / PAGE_SIZE);

  if (loading && cards.length === 0) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-border bg-background p-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-full bg-card-hover" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 bg-card-hover rounded w-40" />
                <div className="h-3 bg-card-hover rounded w-56" />
              </div>
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="rounded-2xl border border-border bg-background p-10 text-center">
        <p className="text-sm font-medium text-foreground">{status === "PENDING" ? "No reported accounts waiting" : "Nothing here yet"}</p>
        <p className="text-xs text-muted mt-1">Accounts people report from the app or the website show up here.</p>
      </div>
    );
  }

  return (
    <>
      <div className={`space-y-3 transition-opacity ${loading ? "opacity-60" : ""}`}>
        {cards.map((card) => (
          <PersonCard
            key={card.user?.id ?? card.latestReportedAt}
            card={card}
            pending={status === "PENDING"}
            busy={busyId === card.user?.id}
            onDismiss={dismiss}
            onBan={(c) => setBanning({ card: c, reason: "", submitting: false, error: "" })}
          />
        ))}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 mt-5">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="px-3 py-1.5 rounded-full border border-border text-xs font-medium text-muted-strong disabled:opacity-40">Previous</button>
          <span className="text-xs text-muted">Page {page} of {pages}</span>
          <button onClick={() => setPage((p) => Math.min(pages, p + 1))} disabled={page >= pages} className="px-3 py-1.5 rounded-full border border-border text-xs font-medium text-muted-strong disabled:opacity-40">Next</button>
        </div>
      )}

      <AdminModal isOpen={!!banning} onClose={() => !banning?.submitting && setBanning(null)} title="Ban account">
        <p className="text-sm text-muted-strong mb-4">
          <span className="font-medium text-foreground">{banning?.card.user?.name}</span> (@{banning?.card.user?.handle}) will be signed out everywhere and can't sign in again. Their {banning?.card.reportCount === 1 ? "report" : `${banning?.card.reportCount} reports`} will be marked as resolved.
        </p>
        <textarea
          value={banning?.reason ?? ""}
          onChange={(e) => setBanning((b) => b && { ...b, reason: e.target.value })}
          placeholder="Reason (shown in the users list), e.g. Impersonating another company."
          rows={3}
          maxLength={500}
          className="w-full px-3 py-2.5 rounded-xl border border-border text-sm text-foreground placeholder:text-muted resize-none focus:outline-none focus:border-border-strong bg-surface-raised"
        />
        {banning?.error && <p className="mt-3 text-xs text-accent">{banning.error}</p>}
        <div className="flex items-center justify-end gap-2 mt-4">
          <button onClick={() => setBanning(null)} disabled={banning?.submitting} className="px-4 py-2 rounded-full border border-border text-sm text-muted-strong font-medium hover:bg-surface-raised transition-colors disabled:opacity-40">Cancel</button>
          <button onClick={submitBan} disabled={banning?.submitting} className="px-4 py-2 rounded-full bg-accent-strong text-sm text-white font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-40 flex items-center gap-2">
            {banning?.submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {banning?.submitting ? "Banning…" : "Ban account"}
          </button>
        </div>
      </AdminModal>
    </>
  );
}

const PersonCard = memo(function PersonCard({ card, pending, busy, onDismiss, onBan }: {
  card: Card;
  pending: boolean;
  busy: boolean;
  onDismiss: (userId: number) => void;
  onBan: (card: Card) => void;
}) {
  const [open, setOpen] = useState(false);
  const { websiteUrl } = useAdminSession(); // the public profile is on the website, not on the admin address
  const user = card.user;
  if (!user) return null;
  const withWords = card.reports.find((r) => r.description);
  const shown = open ? card.reports : [];
  const others = card.reports.filter((r) => r !== withWords);

  return (
    <div className="rounded-2xl border border-border bg-background p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <UserAvatar src={user.avatar ?? undefined} alt={user.name} size={44} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[15px] font-semibold text-foreground truncate">{user.name}</p>
            {user.banned && <span className="px-2 py-0.5 rounded-full bg-accent/10 text-accent text-[11px] font-semibold">Banned</span>}
          </div>
          <p className="text-xs text-muted truncate">
            @{user.handle}{user.title ? ` · ${user.title}` : ""} · {user.followersCount} {user.followersCount === 1 ? "follower" : "followers"}
          </p>
        </div>
        <span className="shrink-0 px-3 py-1 rounded-full bg-accent/10 text-accent text-xs font-semibold">
          {card.reportCount} {card.reportCount === 1 ? "report" : "reports"}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5 mt-3">
        {card.reasons.map((r) => (
          <span key={r.reason} className="px-2.5 py-1 rounded-full bg-accent/10 text-accent text-[11.5px] font-semibold">
            {labelOf(r.reason)}{r.count > 1 ? ` ×${r.count}` : ""}
          </span>
        ))}
      </div>

      {withWords && (
        <p className="mt-3 rounded-xl bg-surface-raised px-3 py-2.5 text-[13px] text-foreground">
          “{withWords.description}”
          <span className="text-muted"> — {withWords.reporter.name} (@{withWords.reporter.handle}), {when(withWords.updatedAt)}</span>
        </p>
      )}

      {card.reportCount > 1 || !withWords ? (
        <button onClick={() => setOpen((o) => !o)} className="mt-2 text-xs text-muted hover:text-foreground transition-colors">
          {open ? "Hide reports" : others.length > 0 && withWords
            ? `Also reported by ${others.slice(0, 2).map((r) => r.reporter.name).join(" and ")}${others.length > 2 ? ` and ${others.length - 2} more` : ""} · show all ${card.reportCount}`
            : `Show ${card.reportCount === 1 ? "the report" : `all ${card.reportCount}`}`}
        </button>
      ) : null}

      {shown.length > 0 && (
        <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
          {shown.map((r) => (
            <li key={r.id} className="flex items-start gap-3 px-3 py-2.5">
              <UserAvatar src={r.reporter.avatar ?? undefined} alt={r.reporter.name} size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-foreground"><span className="font-medium">{r.reporter.name}</span> <span className="text-muted">@{r.reporter.handle} · {when(r.updatedAt)}</span></p>
                <p className="text-xs text-muted-strong">{labelOf(r.reason)}{r.description ? ` — “${r.description}”` : ""}</p>
                {r.resolution && <p className="text-[11.5px] text-muted mt-0.5">Outcome: {r.resolution}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2 mt-4">
        <a href={`${websiteUrl}/${user.handle}`} target="_blank" rel="noopener noreferrer" className="px-4 py-2 rounded-full border border-border text-sm text-muted-strong font-medium hover:bg-surface-raised transition-colors flex items-center gap-1.5">
          View profile <ExternalLink className="w-3.5 h-3.5" />
        </a>
        {pending && (
          <>
            <button onClick={() => onDismiss(user.id)} disabled={busy} className="px-4 py-2 rounded-full border border-border text-sm text-muted-strong font-medium hover:bg-surface-raised transition-colors disabled:opacity-40 flex items-center gap-2">
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}Dismiss
            </button>
            {!user.banned && user.role !== "ADMIN" && (
              <button onClick={() => onBan(card)} disabled={busy} className="px-4 py-2 rounded-full bg-accent-strong text-sm text-white font-medium hover:bg-accent-strong-hover transition-colors disabled:opacity-40">
                Ban account
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
});
