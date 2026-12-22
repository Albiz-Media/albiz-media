"use client";

import { useEffect, useState } from "react";
import Cropper, { type Area } from "react-easy-crop";
import { Loader2 } from "lucide-react";

export type CropAspect = "original" | 1 | 0.8 | number;

const OPTIONS: Array<{ label: string; value: CropAspect }> = [
  { label: "Original", value: "original" },
  { label: "1:1", value: 1 },
  { label: "4:5", value: 0.8 },
  { label: "16:9", value: 16 / 9 },
];

/**
 * The crop step for one photo. Shown above the composer (never instead of it), so the text
 * typed so far is never lost. With several photos it says "Photo 2 of 3" and keeps the shape
 * chosen for the first, like Instagram does for a set.
 */
export function CropStep({ src, position, total, aspect, onAspect, busy, onCancel, onConfirm, cancelLabel }: {
  src: string;
  position: number;
  total: number;
  aspect: CropAspect;
  onAspect: (a: CropAspect) => void;
  busy: boolean;
  onCancel: () => void;
  onConfirm: (area: Area) => void;
  cancelLabel: string;
}) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [natural, setNatural] = useState(1);

  useEffect(() => { setCrop({ x: 0, y: 0 }); setZoom(1); setArea(null); }, [src]);

  const ratio = aspect === "original" ? natural : aspect;

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" aria-label="Crop photo">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-background shadow-2xl">
        <div className="flex h-12 items-center justify-center border-b border-subtle text-[15px] font-extrabold text-foreground">
          {total > 1 ? `Photo ${position} of ${total}` : "Crop photo"}
        </div>
        <div className="relative w-full bg-surface-raised" style={{ height: "min(420px, 60vh)" }}>
          <Cropper
            image={src}
            crop={crop}
            zoom={zoom}
            aspect={ratio}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onCropComplete={(_, px) => setArea(px)}
            onMediaLoaded={(m) => setNatural(m.naturalWidth / Math.max(1, m.naturalHeight))}
            showGrid={false}
            style={{
              containerStyle: { background: "transparent" },
              cropAreaStyle: { border: "2px solid #F44444", boxShadow: "0 0 0 9999px rgba(0,0,0,0.45)" },
            }}
          />
        </div>
        <div className="border-t border-subtle px-5 pb-5 pt-4">
          <div className="mb-4 flex items-center justify-center gap-2" role="radiogroup" aria-label="Shape">
            {OPTIONS.map((opt) => (
              <button
                key={opt.label}
                type="button"
                role="radio"
                aria-checked={aspect === opt.value}
                onClick={() => { onAspect(opt.value); setCrop({ x: 0, y: 0 }); setZoom(1); }}
                className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${aspect === opt.value ? "bg-accent-strong text-white" : "bg-card text-muted-strong hover:bg-card-hover"}`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="flex items-center justify-between">
            <button type="button" onClick={onCancel} disabled={busy} className="rounded-full px-4 py-2 text-sm font-semibold text-muted-strong hover:bg-card disabled:opacity-40">{cancelLabel}</button>
            <button
              type="button"
              onClick={() => area && onConfirm(area)}
              disabled={!area || busy}
              className="flex min-w-[112px] items-center justify-center gap-2 rounded-full bg-accent-strong px-6 py-2 text-sm font-bold text-white hover:bg-accent-strong-hover disabled:opacity-40"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {position < total ? "Next" : "Done"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
