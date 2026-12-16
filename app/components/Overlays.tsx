"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Check, ChevronDown } from "lucide-react";

/**
 * A modal and a dropdown used by the admin AND by website pages (the profile page). They live
 * here, outside `app/admin`, so the website never has to import admin code. The admin files
 * still import them from `app/admin/admin-components`, which re-exports them.
 */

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
