"use client";

import { useState, useEffect } from "react";

function getInitial(name?: string | null): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

// Deterministic per-user gradient so the same person always gets the same
// fallback color across renders/sessions, while different people are
// visually distinguishable at a glance (avatar grids, conversation lists).
// Each pair is a lighter→stronger shade on the same diagonal used for the
// brand's own accent gradient (mine-bubbles, send button, + button).
const AVATAR_PALETTE: [string, string][] = [
  ["#F44444", "#D12B2B"], ["#a78bfa", "#8b5cf6"], ["#2dd4bf", "#14b8a6"], ["#60a5fa", "#2563eb"],
  ["#fbbf24", "#f59e0b"], ["#4ade80", "#16a34a"], ["#f472b6", "#db2777"], ["#818cf8", "#4f46e5"],
];

function getAvatarColor(name?: string | null): string {
  const key = name?.trim() || "?";
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  const [from, to] = AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  return `linear-gradient(135deg, ${from}, ${to})`;
}

interface AvatarProps {
  src?: string | null;
  name?: string | null;
  alt?: string;
  size?: number;
  className?: string;
}

// Single source of truth for rendering a user's profile picture. Falls back to a
// colored initial for a missing src, and re-falls-back on a broken/expired URL
// (blob SAS tokens can go stale — see resolveMediaUrl's "keep stale URL" case)
// instead of showing the browser's native broken-image icon.
export function Avatar({ src, name, alt, size = 40, className = "" }: AvatarProps) {
  const [broken, setBroken] = useState(false);

  useEffect(() => { setBroken(false); }, [src]);

  const showImage = !!src && !broken;
  const label = alt || name || "User";

  return (
    <div
      className={`relative shrink-0 rounded-full overflow-hidden flex items-center justify-center ${className}`}
      style={{ width: size, height: size, background: showImage ? undefined : getAvatarColor(name) }}
      role={showImage ? undefined : "img"}
      aria-label={showImage ? undefined : label}
    >
      {showImage ? (
        <img
          src={src as string}
          alt={label}
          width={size}
          height={size}
          className="w-full h-full object-cover"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
        />
      ) : (
        <span
          className="font-semibold text-white select-none"
          style={{ fontSize: size * 0.4 }}
          aria-hidden="true"
        >
          {getInitial(name)}
        </span>
      )}
    </div>
  );
}
