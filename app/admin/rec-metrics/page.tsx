"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

type Row = { date: string; surface: string; variant: string; metric: string; numerator: number; denominator: number };

const METRICS: { key: string; surface: string; label: string; kind: "ratio" | "count" | "per1000" | "ms" | "gini"; note?: string }[] = [
  { key: "impressions", surface: "home", label: "Home impressions", kind: "count", note: "Before the Phase 2 cut-over this meant 'served', not 'viewed'" },
  { key: "impression_to_engagement", surface: "home", label: "Impression → like/comment/share", kind: "ratio" },
  { key: "relevance_proxy", surface: "home", label: "Relevance proxy (positive action or 8 s+ dwell)", kind: "ratio", note: "Reliable from Phase 4" },
  { key: "negative_feedback_per_1000", surface: "home", label: "Not interested per 1,000 impressions", kind: "per1000" },
  { key: "creator_top1pct_share", surface: "home", label: "Impressions to top 1% of creators", kind: "ratio" },
  { key: "creator_top10pct_share", surface: "home", label: "Impressions to top 10% of creators", kind: "ratio" },
  { key: "creator_gini", surface: "home", label: "Creator concentration (Gini, 0 = even)", kind: "gini" },
  { key: "creators_reached", surface: "home", label: "Creators reached", kind: "count" },
  { key: "playbacks", surface: "shorts", label: "Short playbacks", kind: "count", note: "Signed-in users only; reliable from Phase 4" },
  { key: "watch_completion", surface: "shorts", label: "Watch completion", kind: "ratio" },
  { key: "avg_watch_ms", surface: "shorts", label: "Average watch time (s)", kind: "ms" },
  { key: "fast_skip_rate", surface: "shorts", label: "Fast-skip rate", kind: "ratio" },
  { key: "active_users", surface: "all", label: "Active users", kind: "count", note: "Counted from the day UserActiveDay started" },
  { key: "retention_d1", surface: "all", label: "Retention day 1", kind: "ratio" },
  { key: "retention_d7", surface: "all", label: "Retention day 7", kind: "ratio" },
  { key: "retention_d30", surface: "all", label: "Retention day 30", kind: "ratio" },
];

function value(kind: string, r?: Row): string {
  if (!r) return "–";
  const { numerator: n, denominator: d } = r;
  switch (kind) {
    case "count": return String(Math.round(n));
    case "ratio": return d > 0 ? `${((n / d) * 100).toFixed(1)}%` : "–";
    case "per1000": return d > 0 ? (n / d).toFixed(1) : "–";
    case "ms": return d > 0 ? (n / d / 1000).toFixed(1) : "–";
    case "gini": return d > 0 ? (n / d).toFixed(2) : "–";
  }
  return "–";
}

export default function RecMetricsPage() {
  const [days, setDays] = useState(14);
  const [variant, setVariant] = useState("all");
  const [data, setData] = useState<{ rows: Row[]; since: Record<string, string> } | null>(null);
  const [error, setError] = useState("");
  const [explainId, setExplainId] = useState("");
  const [explain, setExplain] = useState<any>(null);
  const [explainErr, setExplainErr] = useState("");

  useEffect(() => {
    setData(null); setError("");
    fetch(`/api/admin/rec-metrics?days=${days}`).then(async r => {
      if (!r.ok) throw new Error(r.status === 403 ? "Admins only" : "Failed to load");
      setData(await r.json());
    }).catch(e => setError(e.message));
  }, [days]);

  const dates = useMemo(() => Array.from(new Set((data?.rows ?? []).map(r => r.date))).sort().reverse(), [data]);
  const variants = useMemo(() => ["all", ...Array.from(new Set((data?.rows ?? []).map(r => r.variant).filter(v => v !== "all" && v !== "none")))], [data]);
  const index = useMemo(() => {
    const m = new Map<string, Row>();
    for (const r of data?.rows ?? []) m.set(`${r.date}|${r.surface}|${r.variant}|${r.metric}`, r);
    return m;
  }, [data]);

  const runExplain = async () => {
    setExplain(null); setExplainErr("");
    const r = await fetch(`/api/admin/rec-explain?userId=${encodeURIComponent(explainId)}`);
    if (!r.ok) { setExplainErr(r.status === 400 ? "Enter a numeric user id" : "Failed"); return; }
    setExplain(await r.json());
  };

  return (
    <div className="p-6 lg:p-10 max-w-[1400px] mx-auto space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-[28px] font-bold tracking-tight text-foreground">Recommendation metrics</span>
        <div className="flex gap-2 text-xs">
          <select value={days} onChange={e => setDays(Number(e.target.value))} className="border border-border rounded-lg px-2 py-1 bg-background">
            {[7, 14, 30, 90].map(d => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <select value={variant} onChange={e => setVariant(e.target.value)} className="border border-border rounded-lg px-2 py-1 bg-background">
            {variants.map(v => <option key={v} value={v}>Variant: {v}</option>)}
          </select>
        </div>
      </div>
      <p className="text-xs text-muted">Computed nightly for the previous UTC day. “Since” shows the first day with data for each metric; do not compare across a change in how it is measured.</p>

      {error ? <p className="text-sm text-accent">{error}</p> : !data ? (
        <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>
      ) : dates.length === 0 ? (
        <p className="text-sm text-muted">No rollups yet. They appear after the nightly job has run (or run the rollup for a date manually).</p>
      ) : (
        <div className="rounded-xl border border-border overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="border-b border-border text-left text-muted">
              <th className="px-3 py-2 sticky left-0 bg-background">Metric</th>
              <th className="px-3 py-2">Since</th>
              {dates.map(d => <th key={d} className="px-3 py-2 whitespace-nowrap">{d.slice(5)}</th>)}
            </tr></thead>
            <tbody>
              {METRICS.map(m => (
                <tr key={m.key} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 sticky left-0 bg-background">
                    <div className="text-foreground">{m.label}</div>
                    {m.note && <div className="text-[10px] text-muted">{m.note}</div>}
                  </td>
                  <td className="px-3 py-2 text-muted whitespace-nowrap">{data.since[m.key] ?? "–"}</td>
                  {dates.map(d => (
                    <td key={d} className="px-3 py-2 tabular-nums">{value(m.kind, index.get(`${d}|${m.surface}|${m.surface === "all" ? "all" : variant}|${m.key}`))}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="rounded-xl border border-border p-4 space-y-3">
        <p className="text-[10px] font-semibold tracking-widest text-muted uppercase">Explain this feed (admin only)</p>
        <div className="flex gap-2">
          <input value={explainId} onChange={e => setExplainId(e.target.value)} placeholder="User id" className="border border-border rounded-lg px-2 py-1 text-xs bg-background w-32" />
          <button onClick={runExplain} className="px-3 py-1 text-xs rounded-lg border border-border hover:bg-surface-raised">Show latest sessions</button>
        </div>
        {explainErr && <p className="text-xs text-accent">{explainErr}</p>}
        {explain && (explain.sessions.length === 0 ? <p className="text-xs text-muted">No feed sessions for this user.</p> :
          explain.sessions.map((s: any) => (
            <details key={s.id} className="text-xs border border-border rounded-lg p-2">
              <summary className="cursor-pointer">{new Date(s.createdAt).toLocaleString()} · {s.surface}/{s.mode} · seq {s.seq} · {s.algoVersion}{s.variant ? ` · ${s.variant}` : ""} · {s.itemIds.length} items</summary>
              <pre className="mt-2 overflow-auto max-h-72 text-[10px]">{JSON.stringify(s.log, null, 2)}</pre>
            </details>
          )))}
      </div>
    </div>
  );
}
