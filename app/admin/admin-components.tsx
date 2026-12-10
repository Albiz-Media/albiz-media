"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Circle, Check, ChevronDown, Loader2, Users, FileText, Zap, UserPlus, ShieldCheck, Flag, Newspaper, MessagesSquare, type LucideIcon } from "lucide-react";

// Server Components (e.g. app/admin/page.tsx) can't pass function/component
// references as props into these "use client" components — React can only
// serialize plain data across that boundary. Callers pass one of these string
// keys instead, resolved to the real icon here on the client side.
const ICON_MAP = {
  users: Users,
  fileText: FileText,
  zap: Zap,
  userPlus: UserPlus,
  shieldCheck: ShieldCheck,
  flag: Flag,
  newspaper: Newspaper,
  messagesSquare: MessagesSquare,
  circle: Circle,
} as const;

export type AdminIconKey = keyof typeof ICON_MAP;
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine } from "recharts";
import { Avatar } from "@/app/components/Avatar";

// ─── AlbizLogo (copied from template-page.tsx) ───
export function AlbizLogo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size * (104 / 121)} viewBox="0 0 121 104" fill="none">
      <path d="M71.9121 20.311L59.8833 0L9.15527e-05 103.861H23.2838L71.9121 20.311Z" fill="#FF4444" />
      <path d="M96.0998 62.0821L83.9408 41.9091L47.9848 103.861H71.9121L96.0998 62.0821Z" fill="#FF4444" />
      <path d="M120.15 103.861L108.381 83.2972L96.0998 103.861H120.15Z" fill="#FF4444" />
      <path d="M108.058 83.3157L96.1438 62.4531L84.0538 83.3157L96.1438 103.795L108.058 83.3157Z" fill="#AF1212" />
      <path d="M47.661 62.4531L60.0422 83.3157L47.661 103.795L35.7549 82.5496L47.661 62.4531Z" fill="#AF1212" />
    </svg>
  );
}

// ─── VerifiedBadge ───
export function VerifiedBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      <Circle className="w-3.5 h-3.5 fill-accent text-accent" />
      <Check className="w-2 h-2 text-white absolute" strokeWidth={3} />
    </span>
  );
}

// ─── Sparkline ───
export function Sparkline({ data, color = "#F44444", width = 80, height = 30 }: { data: number[]; color?: string; width?: number; height?: number }) {
  const max = Math.max(...data);
  const min = Math.min(...data);
  const range = max - min || 1;
  const points = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * width;
    const y = height - ((v - min) / range) * height;
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg width={width} height={height} className="flex-shrink-0">
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={points} />
    </svg>
  );
}

// ─── AdminStatCard ───
export function AdminStatCard({ label, value, change, up, sparkline, icon }: { label: string; value: string; change: number; up: boolean; sparkline: number[]; icon?: AdminIconKey }) {
  const Icon = icon ? ICON_MAP[icon] : null;
  return (
    <div className="rounded-2xl border border-border p-5 bg-background">
      <div className="flex items-center justify-between mb-4">
        {Icon && (
          <div className="w-11 h-11 rounded-full bg-accent/10 flex items-center justify-center flex-shrink-0">
            <Icon className="w-[18px] h-[18px] text-accent" />
          </div>
        )}
        <Sparkline data={sparkline} color={up ? "#F44444" : "#a3a3a3"} width={64} height={26} />
      </div>
      <p className="text-sm text-muted mb-2">{label}</p>
      <div className="flex items-baseline gap-2">
        <span className="text-[28px] leading-none font-bold text-foreground">{value}</span>
        <span className={`text-[11px] font-medium flex items-center gap-0.5 ${up ? "text-[#22c55e]" : "text-accent"}`}>
          {up ? "▲" : "▼"} {change}%
        </span>
      </div>
    </div>
  );
}

// ─── AdminPillTabs ───
export function AdminPillTabs({ tabs, activeTab, onTabChange }: { tabs: string[]; activeTab: number; onTabChange: (i: number) => void }) {
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-1">
      {tabs.map((tab, i) => (
        <button
          key={tab}
          onClick={() => onTabChange(i)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${i === activeTab
              ? "bg-accent-strong text-white"
              : "bg-card text-muted-strong hover:bg-card-hover hover:text-foreground border border-border"
            }`}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

// ─── StatusBadge ───
export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    active: "bg-[#22c55e]/10 text-[#22c55e]",
    published: "bg-[#22c55e]/10 text-[#22c55e]",
    banned: "bg-accent/10 text-accent",
    flagged: "bg-[#F59E0B]/10 text-[#D97706]",
    pending: "bg-[#F59E0B]/10 text-[#D97706]",
    draft: "bg-muted-strong/10 text-muted-strong",
    featured: "bg-accent/10 text-accent",
    submitted: "bg-[#3B82F6]/10 text-[#3B82F6]",
    under_review: "bg-[#F59E0B]/10 text-[#D97706]",
    revision_requested: "bg-accent/10 text-accent",
    approved: "bg-[#22c55e]/10 text-[#22c55e]",
  };
  const labels: Record<string, string> = {
    under_review: "Under review",
    revision_requested: "Revision",
    submitted: "Submitted",
    approved: "Approved",
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize ${styles[status] || "bg-card text-muted-strong"}`}>
      {labels[status] ?? status}
    </span>
  );
}

// ─── RoleBadge ───
export function RoleBadge({ role }: { role: "CIRCLE" | "NORMAL" | "ADMIN" | "AUTHOR" | "EDITOR" | "UPLOADER" }) {
  if (role === "UPLOADER") {
    return <span className="bg-orange-500/10 text-orange-600 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-orange-500/20">Shorts</span>;
  }
  if (role === "CIRCLE") {
    return (
      <span className="flex items-center gap-1 bg-red-500/10 text-accent px-2 py-0.5 rounded-full text-[10px] font-semibold border border-red-500/20">
        <Circle className="w-2.5 h-2.5" />
        Circle
      </span>
    );
  }
  if (role === "ADMIN") {
    return <span className="bg-card text-foreground px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border">Admin</span>;
  }
  if (role === "AUTHOR") {
    return <span className="bg-purple-500/10 text-purple-600 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-purple-500/20">Author</span>;
  }
  if (role === "EDITOR") {
    return <span className="bg-sky-500/10 text-sky-600 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-sky-500/20">Editor</span>;
  }
  return <span className="bg-card text-muted px-2 py-0.5 rounded-full text-[10px] font-semibold border border-border">Normal</span>;
}

// ─── AdminChart (trading-style, full detail) ───

function CrosshairCursor({ points, width, height }: any) {
  if (!points?.length) return null;
  const { x, y } = points[0];
  if (!isFinite(x) || !isFinite(y)) return null;
  return (
    <g>
      <line x1={x} y1={0} x2={x} y2={height} stroke="#d4d4d4" strokeWidth={1} />
      <line x1={0} y1={y} x2={width} y2={y} stroke="#e5e5e5" strokeWidth={1} strokeDasharray="3 3" />
    </g>
  );
}

function makeTradingTooltip(color: string) {
  return function TradingTooltip({ active, payload, label }: any) {
    if (!active || !payload?.length || !label) return null;
    const { value, cumulative, pct } = payload[0]?.payload ?? {};
    const isUp = (pct ?? 0) >= 0;
    const fmt = (v: number) =>
      v >= 1_000_000 ? `${(v / 1_000_000).toFixed(2)}M`
      : v >= 1_000   ? `${(v / 1_000).toFixed(1)}k`
      : `${v.toLocaleString("en-US")}`;
    return (
      <div className="rounded-xl overflow-hidden min-w-[170px]" style={{ background: color, boxShadow: `0 8px 32px ${color}55` }}>
        <div className="px-4 pt-3 pb-2.5">
          <p className="text-[10px] text-white/50 uppercase tracking-wider mb-2">{label}</p>
          <p className="text-2xl font-bold text-white leading-none">{fmt(value ?? 0)}</p>
          {pct !== 0 && pct != null && (
            <p className="text-[11px] mt-1.5 font-semibold text-white/70">
              {isUp ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}% vs prev period
            </p>
          )}
        </div>
        <div className="px-4 py-2.5 border-t border-white/10">
          <div className="flex items-center justify-between gap-6">
            <span className="text-[10px] font-bold text-white/50 uppercase tracking-wider">Cumulative</span>
            <span className="text-[11px] font-bold text-white">{fmt(cumulative ?? 0)}</span>
          </div>
        </div>
      </div>
    );
  };
}

function makeSample(n: number, labels: string[]): { date: string; value: number }[] {
  return Array.from({ length: n }, (_, i) => ({
    date: labels[i] ?? `${i + 1}`,
    value: Math.round(420 + 260 * Math.sin(i * 0.48 + 1.2) + ((i * 23 + 7) % 13) * 48),
  }));
}

const MONTH_LABELS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

export function AdminChart({ data, title, color = "#F44444" }: {
  data: { date: string; value: number }[];
  title: string;
  color?: string;
}) {
  const isEmpty = !data || data.length === 0;
  const displayData = isEmpty ? makeSample(12, MONTH_LABELS) : data;

  const padded = displayData.length < 2
    ? [{ date: "", value: 0 }, ...displayData]
    : displayData;

  let cumulative = 0;
  const chartData = padded.map((d, i) => {
    cumulative += d.value;
    const prev = padded[i - 1]?.value ?? d.value;
    const pct = prev > 0 ? ((d.value - prev) / prev) * 100 : 0;
    return { date: d.date, value: d.value, cumulative, pct };
  });

  const total = cumulative;
  const values = chartData.map(d => d.value);
  const avg = Math.round(values.reduce((s, v) => s + v, 0) / values.length);
  const firstVal = padded[0]?.value ?? 0;
  const lastVal  = padded[padded.length - 1]?.value ?? 0;
  const pctChange = firstVal > 0 ? ((lastVal - firstVal) / firstVal) * 100 : 0;
  const isUp = lastVal >= firstVal;
  const gradId = `tg-${title.replace(/[^a-z0-9]/gi, "")}`;

  const tickFmt = (v: number) =>
    v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M`
    : v >= 1_000   ? `${(v / 1_000).toFixed(0)}k`
    : v === 0      ? "0"
    : `${v}`;

  return (
    <div className="rounded-xl border border-border bg-background overflow-hidden">
      {/* Header */}
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted mb-1">{title}</p>
            <p className="text-[30px] font-bold text-foreground tracking-tight leading-none">
              {total.toLocaleString("en-US")}
            </p>
          </div>
          <div className="flex items-center gap-2 mt-1">
            {isEmpty && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-card text-muted">Sample</span>
            )}
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
              isUp ? "bg-[#22c55e]/10 text-[#22c55e]" : "bg-accent/10 text-accent"
            }`}>
              {isUp ? "+" : ""}{pctChange.toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Chart */}
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={chartData} margin={{ top: 8, right: 20, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor={color} stopOpacity={0.14} />
              <stop offset="75%"  stopColor={color} stopOpacity={0.04} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>

          <CartesianGrid vertical={false} stroke="#f0f0f0" />

          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#a3a3a3" }}
            dy={10}
            padding={{ left: 10, right: 10 }}
            interval="preserveStartEnd"
          />

          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#a3a3a3" }}
            tickFormatter={tickFmt}
            width={52}
            tickCount={5}
            domain={["auto", "auto"]}
          />

          <Tooltip
            content={(props: any) => makeTradingTooltip(color)(props)}
            cursor={<CrosshairCursor />}
          />

          <ReferenceLine
            y={avg}
            stroke="#d4d4d4"
            strokeDasharray="4 3"
            label={{ value: "avg", position: "insideTopRight", fontSize: 10, fill: "#c5c5c5", dy: -6 }}
          />

          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradId})`}
            dot={false}
            activeDot={{ r: 5, fill: color, stroke: "white", strokeWidth: 2.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─── UserGrowthChart ───

function UserTooltip({ active, payload, label, granularity }: any) {
  if (!active || !payload?.length || !label) return null;
  const { value, newUsers } = payload[0]?.payload ?? {};
  const periodLabel = granularity === "week" ? "this week" : "this day";
  return (
    <div className="rounded-xl px-4 py-3 min-w-[155px]" style={{ background: "#F44444", boxShadow: "0 8px 32px rgba(244,68,68,0.35)" }}>
      <p className="text-[10px] text-white/60 mb-1.5 uppercase tracking-wider">{label}</p>
      <p className="text-xl font-bold text-white leading-none">{(value ?? 0).toLocaleString("en-US")}</p>
      <p className="text-[10px] text-white/50 mt-0.5">total users</p>
      {newUsers > 0 && (
        <p className="text-[11px] mt-2 font-semibold text-white/90">+{newUsers.toLocaleString("en-US")} {periodLabel}</p>
      )}
    </div>
  );
}

export function UserGrowthChart({
  data,
  currentTotal,
  granularity = "day",
}: {
  data: { date: string; value: number }[];
  currentTotal?: number;
  granularity?: "day" | "week";
}) {
  const hasData = data.length > 0;
  const chartData = data.map((d, i) => ({
    ...d,
    newUsers: i === 0 ? 0 : d.value - data[i - 1].value,
  }));

  const displayTotal = currentTotal ?? chartData[chartData.length - 1]?.value ?? 0;
  const firstVal = chartData[0]?.value ?? 0;
  const netNew = displayTotal - firstVal;
  const pctChange = firstVal > 0 ? ((displayTotal - firstVal) / firstVal) * 100 : 0;
  const isUp = displayTotal >= firstVal;

  // Auto-compute x-axis tick interval: aim for ~6 labels regardless of data density
  const xInterval = Math.max(0, Math.floor(chartData.length / 6) - 1);

  const tickFmt = (v: number) =>
    v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M`
    : v >= 1_000   ? `${Math.round(v / 1_000)}k`
    : v.toString();

  return (
    <div className="rounded-xl border border-border bg-background overflow-hidden">
      <div className="px-5 pt-5 pb-3">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-muted mb-1">Total Users</p>
            <p className="text-[30px] font-bold text-foreground tracking-tight leading-none">
              {displayTotal.toLocaleString("en-US")}
            </p>
            {hasData && netNew > 0 && (
              <p className="text-[11px] text-[#22c55e] mt-1.5 font-medium">
                +{netNew.toLocaleString("en-US")} in this period
              </p>
            )}
          </div>
          {hasData && (
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full mt-1 ${
              isUp ? "bg-[#22c55e]/10 text-[#22c55e]" : "bg-accent/10 text-accent"
            }`}>
              {isUp ? "+" : ""}{pctChange.toFixed(1)}%
            </span>
          )}
        </div>
      </div>

      {!hasData ? (
        <div className="h-[224px] flex items-center justify-center">
          <p className="text-sm text-muted">No signup data yet</p>
        </div>
      ) : (
      <ResponsiveContainer width="100%" height={224}>
        <AreaChart data={chartData} margin={{ top: 4, right: 20, bottom: 0, left: 4 }}>
          <defs>
            <linearGradient id="ug-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor="#F44444" stopOpacity={0.13} />
              <stop offset="100%" stopColor="#F44444" stopOpacity={0} />
            </linearGradient>
          </defs>

          <CartesianGrid vertical={false} stroke="#f0f0f0" />

          <XAxis
            dataKey="date"
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#a3a3a3" }}
            dy={10}
            padding={{ left: 10, right: 10 }}
            interval={xInterval}
          />

          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 11, fill: "#a3a3a3" }}
            tickFormatter={tickFmt}
            width={44}
            tickCount={5}
            domain={["auto", "auto"]}
          />

          <Tooltip
            content={<UserTooltip granularity={granularity} />}
            cursor={<CrosshairCursor />}
          />

          <Area
            type="natural"
            dataKey="value"
            stroke="#F44444"
            strokeWidth={2}
            fill="url(#ug-grad)"
            dot={false}
            activeDot={{ r: 5, fill: "#F44444", stroke: "white", strokeWidth: 2.5 }}
          />
        </AreaChart>
      </ResponsiveContainer>
      )}
    </div>
  );
}


// ─── AdminModal ───
export function AdminModal({ isOpen, onClose, title, children }: { isOpen: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: "spring", duration: 0.15, bounce: 0.15 }}
            className="relative bg-background rounded-2xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-border flex-shrink-0 bg-background z-10">
              <h3 className="font-semibold text-foreground">{title}</h3>
              <button onClick={onClose} className="p-1.5 hover:bg-card rounded-lg transition-colors">
                <X className="w-5 h-5 text-muted" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 scrollbar-hide">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

// ─── Dropdown ───

export interface DropdownOption {
  value: string;
  label: string;
  description?: string;
  badge?: { label: string; color?: string; bg?: string; className?: string };
}

export function Dropdown({
  value,
  onChange,
  options,
  placeholder = "Select…",
  className,
  isStatic = false,
}: {
  value: string;
  onChange: (v: string) => void;
  options: DropdownOption[];
  placeholder?: string;
  className?: string;
  isStatic?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handle(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, []);

  const selected = options.find(o => o.value === value);

  return (
    <div ref={ref} className={`relative ${className ?? ""}`}>
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-raised border border-border text-sm text-left hover:bg-card transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0 overflow-hidden">
          {selected?.badge && (
            <span
              style={selected.badge.color && selected.badge.bg ? { background: selected.badge.bg, color: selected.badge.color } : undefined}
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0 ${selected.badge.className ?? ""}`}
            >
              {selected.badge.label}
            </span>
          )}
          <span className="text-sm text-foreground font-medium truncate">
            {selected ? selected.label : placeholder}
          </span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-muted flex-shrink-0 transition-transform duration-150 ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={isStatic ? { opacity: 0, height: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            animate={isStatic ? { opacity: 1, height: "auto" } : { opacity: 1, y: 0, scale: 1 }}
            exit={isStatic ? { opacity: 0, height: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
            transition={{ type: "spring", duration: 0.15, bounce: 0 }}
            className={`${isStatic ? "relative mt-1 bg-transparent border-none shadow-none" : "absolute z-30 top-full mt-1 left-0 right-0 bg-background border border-border rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.12)]"} overflow-y-auto max-h-[240px] py-1`}
          >
            {options.map(o => (
              <button
                key={o.value}
                type="button"
                onClick={() => { onChange(o.value); setOpen(false); }}
                className={`w-full flex items-center gap-3 px-3 py-2 text-left transition-colors cursor-pointer hover:bg-surface-raised rounded-lg ${value === o.value ? "bg-surface-raised" : ""}`}
              >
                <div className="flex-1 min-w-0 flex flex-col">
                  <span className="text-[13px] font-medium text-foreground truncate">{o.label}</span>
                  {o.description && <span className="text-[11px] text-muted truncate">{o.description}</span>}
                </div>
                {value === o.value && <Check className="w-4 h-4 text-accent flex-shrink-0" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Button ───

type ButtonVariant = "primary" | "secondary" | "dark";
type ButtonSize = "sm" | "md";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:   "bg-accent-strong text-white hover:bg-accent-strong-hover",
  secondary: "bg-background border border-border text-muted-strong hover:bg-surface-raised",
  dark:      "bg-foreground text-white hover:bg-body",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-3 py-1.5 text-xs gap-1.5",
  md: "px-4 py-2 text-sm gap-2",
};

export function Button({
  children,
  onClick,
  type = "button",
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  icon: Icon,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: "button" | "submit" | "reset";
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  icon?: LucideIcon;
  className?: string;
}) {
  const iconSize = size === "sm" ? "w-3.5 h-3.5" : "w-4 h-4";
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${BUTTON_SIZES[size]} ${BUTTON_VARIANTS[variant]} ${className}`}
    >
      {loading ? <Loader2 className={`${iconSize} animate-spin`} /> : Icon && <Icon className={iconSize} />}
      {children}
    </button>
  );
}

// ─── UserAvatar ───
export function UserAvatar({ src, alt, size = 40 }: { src?: string; alt: string; size?: number }) {
  return <Avatar src={src} name={alt} alt={alt} size={size} className="ring-1 ring-border" />;
}

// ─── ConfirmModal ───
export function ConfirmModal({ isOpen, onClose, onConfirm, title, message, confirmText = "Confirm", cancelText = "Cancel", isSubmitting = false }: { isOpen: boolean; onClose: () => void; onConfirm: () => void; title: string; message: string; confirmText?: string; cancelText?: string; isSubmitting?: boolean }) {
  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-black/40 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ type: "spring", duration: 0.15, bounce: 0.15 }}
            className="relative bg-background rounded-2xl shadow-2xl w-full max-w-md mx-4 overflow-hidden"
          >
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-full bg-[#FFF0F0] flex items-center justify-center flex-shrink-0">
                  <svg viewBox="0 0 121 104" fill="none" className="w-5 h-5">
                    <path d="M71.9121 20.311L59.8833 0L9.15527e-05 103.861H23.2838L71.9121 20.311Z" fill="#F44444" />
                    <path d="M96.0998 62.0821L83.9408 41.9091L47.9848 103.861H71.9121L96.0998 62.0821Z" fill="#F44444" />
                    <path d="M120.15 103.861L108.381 83.2972L96.0998 103.861H120.15Z" fill="#F44444" />
                  </svg>
                </div>
                <h3 className="font-semibold text-foreground">{title}</h3>
              </div>
              <p className="text-sm text-muted-strong mb-6">{message}</p>
              <div className="flex gap-3">
                <button
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl border border-border text-sm font-medium text-muted-strong hover:bg-surface-raised disabled:opacity-50 transition-colors"
                >
                  {cancelText}
                </button>
                <button
                  onClick={onConfirm}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-accent-strong text-white text-sm font-medium hover:bg-accent-strong-hover disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {confirmText}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
