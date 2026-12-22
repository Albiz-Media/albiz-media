"use client";

import { useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";

/**
 * "Is it really you?" for deactivating or deleting: the password, or for accounts
 * that sign in with Google or Apple (no password) an emailed code.
 */
export function ConfirmProof({
  action,
  hasPassword,
  email,
  password,
  onPassword,
  code,
  onCode,
  error,
  onForgot,
}: {
  action: "deactivation" | "deletion";
  hasPassword: boolean;
  email: string;
  password: string;
  onPassword: (value: string) => void;
  code: string;
  onCode: (value: string) => void;
  error: string;
  onForgot: () => void;
}) {
  const [show, setShow] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState("");

  const sendCode = async () => {
    setSending(true);
    setSendError("");
    try {
      const response = await fetch("/api/account/code", { method: "POST" });
      if (response.ok) setSent(true);
      else setSendError(response.status === 429 ? "Too many codes. Try again later." : "Could not send the code. Try again.");
    } catch {
      setSendError("Could not send the code. Try again.");
    } finally {
      setSending(false);
    }
  };

  if (!hasPassword) {
    return (
      <>
        <p className="text-sm font-medium text-foreground mb-3">
          You sign in with Google or Apple, so we will email a 6-digit code{email ? ` to ${email}` : ""}.
        </p>
        <button
          type="button"
          onClick={sendCode}
          disabled={sending}
          className="w-full py-3 rounded-xl border border-border text-sm font-medium text-foreground hover:bg-surface-raised transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {sending && <Loader2 className="w-4 h-4 animate-spin" />}
          {sent ? "Email me a new code" : "Email me a code"}
        </button>
        {sendError && <p className="mt-2 text-xs text-accent">{sendError}</p>}
        <input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => onCode(e.target.value.replace(/\D/g, ""))}
          placeholder="Enter the 6-digit code"
          className="mt-3 w-full px-4 py-3 rounded-xl border border-border text-sm text-foreground focus:outline-none focus:border-accent transition-colors"
        />
        {error && <p className="mt-2 text-xs text-accent">{error}</p>}
      </>
    );
  }

  return (
    <>
      <p className="text-sm font-medium text-foreground mb-3">To confirm {action}, please enter your password.</p>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          value={password}
          onChange={(e) => onPassword(e.target.value)}
          placeholder="Enter your password"
          className="w-full px-4 py-3 pr-12 rounded-xl border border-border text-sm text-foreground focus:outline-none focus:border-accent transition-colors"
        />
        <button
          type="button"
          onClick={() => setShow(!show)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted hover:text-foreground transition-colors"
        >
          {show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-accent">{error}</p>}
      <button type="button" onClick={onForgot} className="mt-3 text-xs text-muted hover:text-foreground transition-colors">
        Forgot password?
      </button>
    </>
  );
}
