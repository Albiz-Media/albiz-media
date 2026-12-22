// The one status label of the app ("Active", "Connected", "This device").
// Every place uses this, so the look changes here only.

type Tone = "success" | "warning" | "neutral";

const TONES: Record<Tone, { chip: string; dot: string }> = {
  success: {
    chip: "text-success-on-tint bg-success-tint border-success-tint-border",
    dot: "bg-success-dot",
  },
  warning: {
    chip: "text-warning-on-tint bg-warning-tint border-warning-tint-border",
    dot: "bg-warning-dot",
  },
  neutral: {
    chip: "text-muted-strong bg-card border-border",
    dot: "bg-muted",
  },
};

export function StatusChip({ tone = "success", children }: { tone?: Tone; children: React.ReactNode }) {
  const t = TONES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold leading-none whitespace-nowrap ${t.chip}`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}
