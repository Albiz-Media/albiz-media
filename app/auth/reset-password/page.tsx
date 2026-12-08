"use client";

import { checkPassword, PASSWORD_HINT } from "@/lib/password-policy";
import { useState, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { AlbizLogo } from "@/app/lib/shared-components";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const passwordProblem = checkPassword(password);
    if (passwordProblem) { setError(passwordProblem); return; }
    if (password !== confirm) { setError("Passwords do not match"); return; }
    if (!token) { setError("Invalid reset link"); return; }

    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (res.ok) {
        setDone(true);
      } else {
        setError(data.error || "Something went wrong");
      }
    } catch {
      setError("Connection error — try again");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen overflow-y-auto flex items-center justify-center bg-foreground">
      <div className="w-full max-w-sm px-6">
        <div className="flex justify-center mb-8">
          <AlbizLogo size={48} />
        </div>

        <div className="bg-[#141414] border border-body rounded-2xl p-8">
          {!done ? (
            <>
              <h1 className="text-xl font-bold text-border mb-1">Set a new password</h1>
              <p className="text-sm text-muted mb-6">Choose a strong password for your account.</p>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-medium text-muted block mb-1.5">New password</label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={e => { setPassword(e.target.value); setError(""); }}
                      placeholder={PASSWORD_HINT}
                      className="w-full px-4 py-2.5 rounded-xl bg-[#1a1a1a] border border-body text-sm text-border outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-all pr-10 placeholder:text-muted-strong"
                      autoFocus
                    />
                    <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-strong hover:text-muted">
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-medium text-muted block mb-1.5">Confirm password</label>
                  <input
                    type="password"
                    value={confirm}
                    onChange={e => { setConfirm(e.target.value); setError(""); }}
                    placeholder="Repeat your password"
                    className="w-full px-4 py-2.5 rounded-xl bg-[#1a1a1a] border border-body text-sm text-border outline-none focus:border-accent focus:ring-1 focus:ring-accent/20 transition-all placeholder:text-muted-strong"
                  />
                </div>
                {error && <p className="text-xs text-accent text-center">{error}</p>}
                <button
                  type="submit"
                  disabled={loading || !password.trim() || !confirm.trim()}
                  className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Set new password
                </button>
              </form>
            </>
          ) : (
            <div className="text-center">
              <h1 className="text-xl font-bold text-border mb-2">Password updated</h1>
              <p className="text-sm text-muted mb-6">Your password has been changed. Sign in with your new password.</p>
              <button
                onClick={() => router.push("/")}
                className="w-full py-2.5 rounded-xl bg-accent-strong text-white font-medium hover:bg-accent-strong-hover transition-colors cursor-pointer"
              >
                Sign in
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={
      <div className="h-screen overflow-y-auto flex items-center justify-center bg-card">
        <div className="w-full max-w-sm px-6">
          <div className="flex justify-center mb-8">
            <AlbizLogo size={44} />
          </div>
          <div className="bg-background border border-border rounded-2xl shadow-[0_1px_4px_rgba(0,0,0,0.06)] p-10 flex justify-center">
            <Loader2 className="w-5 h-5 text-muted animate-spin" />
          </div>
        </div>
      </div>
    }>
      <ResetPasswordContent />
    </Suspense>
  );
}
