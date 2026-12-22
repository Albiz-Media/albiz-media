"use client";

import { memo, useState } from "react";
import { ArrowLeft, FileText, Loader2, Trash2 } from "lucide-react";
import { editedAgo, isVideoUrl, plainOf } from "./editor-utils";

export type DraftRow = {
  id: number;
  content: string | null;
  description: string | null;
  image: string | null;
  media?: Array<{ url: string; kind?: string }>;
  createdAt?: string;
  date?: string;
  contentScope?: string;
  visibility?: string;
};

function metaOf(d: DraftRow): string {
  const count = d.media?.length ?? (d.image ? 1 : 0);
  const parts = [
    d.createdAt ? `Edited ${editedAgo(d.createdAt)}` : d.date ?? "",
    count === 0 ? "text only" : `${count} ${count === 1 ? "photo" : "photos"}`,
  ];
  if (d.description) parts.push(d.description);
  if (d.visibility === "circle") parts.push("Circle members");
  return parts.filter(Boolean).join(" · ");
}

function DraftsViewInner({ drafts, editingId, onBack, onOpen, onDelete }: {
  drafts: DraftRow[] | null;
  editingId: number | null;
  onBack: () => void;
  onOpen: (draft: DraftRow) => void;
  onDelete: (id: number) => Promise<boolean>;
}) {
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);

  return (
    <>
      <div className="grid h-14 flex-none grid-cols-[96px_1fr_96px] items-center border-b border-subtle px-3 max-md:h-[52px] max-md:grid-cols-[64px_1fr_64px]">
        <button type="button" onClick={onBack} aria-label="Back to your post" className="grid h-9 w-9 place-items-center rounded-full text-muted-strong hover:bg-card">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="text-center text-[17px] font-extrabold text-foreground">Drafts</h2>
        <span />
      </div>
      <div className="min-h-[320px] flex-1 overflow-y-auto px-2 py-1.5">
        {drafts === null ? (
          <div className="grid h-40 place-items-center"><Loader2 className="h-5 w-5 animate-spin text-muted" aria-label="Loading drafts" /></div>
        ) : drafts.length === 0 ? (
          <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
            <span className="grid h-12 w-12 place-items-center rounded-full bg-card text-muted"><FileText className="h-6 w-6" aria-hidden /></span>
            <p className="text-[15px] font-bold text-foreground">No drafts yet</p>
            <p className="text-[13px] text-muted">Save a post as a draft to finish it later.</p>
          </div>
        ) : (
          <ul>
            {drafts.map((d) => {
              const cover = d.media?.[0]?.url ?? d.image ?? null;
              const text = plainOf(d.content) || (cover ? "Photo draft" : "Untitled draft");
              return (
                <li key={d.id}>
                  <div className={`group flex items-center gap-3 rounded-[14px] px-3 py-2.5 transition-colors ${editingId === d.id ? "bg-accent-tint" : "hover:bg-surface-raised"}`}>
                    <button type="button" onClick={() => onOpen(d)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      {cover ? (
                        isVideoUrl(cover)
                          ? <video src={cover} muted playsInline preload="metadata" className="h-[52px] w-[52px] flex-none rounded-[10px] bg-card object-cover" />
                          : <img src={cover} alt="" className="h-[52px] w-[52px] flex-none rounded-[10px] bg-card object-cover" />
                      ) : (
                        <span className="grid h-[52px] w-[52px] flex-none place-items-center rounded-[10px] bg-card text-muted"><FileText className="h-5 w-5" aria-hidden /></span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14.5px] font-semibold text-foreground">{text}</span>
                        <span className="block truncate text-[12.5px] text-muted">{editingId === d.id ? "Editing now · " : ""}{metaOf(d)}</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmId(confirmId === d.id ? null : d.id)}
                      aria-label="Delete draft"
                      className="grid h-9 w-9 flex-none place-items-center rounded-full text-muted hover:bg-card hover:text-accent-strong"
                    >
                      <Trash2 className="h-[18px] w-[18px]" />
                    </button>
                  </div>
                  {confirmId === d.id && (
                    <div role="alertdialog" aria-label="Delete this draft?" className="mx-3 mb-1.5 flex items-center gap-2 rounded-xl bg-accent-tint px-3 py-2.5 text-[13.5px] font-bold text-accent-on-tint md:ml-[76px]">
                      Delete this draft?
                      <span className="flex-1" />
                      <button type="button" onClick={() => setConfirmId(null)} className="h-[30px] rounded-full bg-background px-3 text-[13px] font-extrabold text-foreground">Cancel</button>
                      <button
                        type="button"
                        disabled={deleting === d.id}
                        onClick={async () => { setDeleting(d.id); const ok = await onDelete(d.id); setDeleting(null); if (ok) setConfirmId(null); }}
                        className="flex h-[30px] items-center gap-1.5 rounded-full bg-accent-strong px-3 text-[13px] font-extrabold text-white disabled:opacity-60"
                      >
                        {deleting === d.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}Delete
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <p className="px-6 pb-4 pt-3 text-center text-[12.5px] text-muted">Drafts are only visible to you. Tap one to keep editing.</p>
      </div>
    </>
  );
}

export const DraftsView = memo(DraftsViewInner);
