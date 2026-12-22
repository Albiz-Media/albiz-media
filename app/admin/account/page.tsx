"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Lock, ShieldCheck } from "lucide-react";
import { useAdminSession } from "../admin-session";
import { Banner, clock, CodeBoxes, Field, maskEmail, post, useCountdown } from "../auth-ui";
import "./account.css";

/**
 * Account & security: the admin's own two-step verification (turn on with an emailed code, turn off
 * with the password). Screens as approved in docs/admin-split-preview/account.
 */

const ROLE_TITLES: Record<string, string> = { ADMIN: "Platform Administrator" };
const RESEND_AFTER_SECONDS = 60;

type Mode = "idle" | "code" | "off-password";

export default function AccountPage() {
  const { user, refresh } = useAdminSession();
  const [enabled, setEnabled] = useState(user.twoFactorEnabled);
  const [mode, setMode] = useState<Mode>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justTurnedOn, setJustTurnedOn] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [reveal, setReveal] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const left = useCountdown(RESEND_AFTER_SECONDS, sentAt);
  const masked = maskEmail(user.email);

  const reset = () => { setMode("idle"); setCode(""); setPassword(""); setReveal(false); setError(null); };

  const sendCode = async () => {
    setBusy(true); setError(null);
    const { status, data } = await post("/api/admin/account/two-step/send", {});
    setBusy(false);
    if (status === 200) { setMode("code"); setCode(""); setSentAt(Date.now()); return; }
    if (status === 409) { setEnabled(true); refresh(); return; }
    setError(data.error ?? "We could not send the code. Try again.");
  };

  const confirm = async (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length !== 6 || busy) return;
    setBusy(true); setError(null);
    const { status, data } = await post("/api/admin/account/two-step/confirm", { code });
    setBusy(false);
    if (status === 200) { setEnabled(true); setJustTurnedOn(true); reset(); refresh(); return; }
    setError(data.error ?? "That code didn't work. Check the newest email, or ask for a new code.");
  };

  const turnOff = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!password || busy) return;
    setBusy(true); setError(null);
    const { status, data } = await post("/api/admin/account/two-step/disable", { password });
    setBusy(false);
    if (status === 200) { setEnabled(false); setJustTurnedOn(false); reset(); refresh(); return; }
    setError(data.error ?? "That password is not right.");
  };

  const Pill = enabled
    ? <span className="ac-pill on"><i /> On</span>
    : <span className="ac-pill off"><i /> Off</span>;

  return (
    <div className="aa p-6 lg:p-10">
      <div className="ac">
        <h1>Account &amp; security</h1>
        <p className="ac-sub">Protect the account you use to sign in to the admin.</p>

        <div className="ac-cards">
          {/* ── Two-step: on, with the password step ── */}
          {enabled && mode === "off-password" && (
            <section className="ac-card">
              <div className="ac-hd">
                <div><h2>Turn off two-step verification?</h2><p>Sign-in will only need your password. Enter it to confirm that it&apos;s you.</p></div>
                {Pill}
              </div>
              <form className="ac-bd" onSubmit={turnOff}>
                {error && <Banner kind="err"><b>{error}</b></Banner>}
                <Field
                  id="ac-password" label="Password" icon={<Lock size={17} />} value={password} onChange={setPassword}
                  placeholder="Your password" autoComplete="current-password" autoFocus bad={!!error} disabled={busy}
                  reveal={{ shown: reveal, toggle: () => setReveal((v) => !v) }}
                />
                <div className="ac-btns">
                  <button type="submit" className="aa-btn danger" disabled={busy || !password}>
                    {busy ? <><span className="aa-spin"><Loader2 size={16} /></span> Turning off…</> : "Turn off two-step"}
                  </button>
                  <button type="button" className="aa-btn ghost" onClick={reset} disabled={busy}>Keep it on</button>
                </div>
              </form>
            </section>
          )}

          {/* ── Two-step: on ── */}
          {enabled && mode !== "off-password" && (
            <section className="ac-card">
              <div className="ac-hd">
                <div><h2>Two-step verification</h2><p>Every sign-in asks for a code we email to <b>{masked}</b>.</p></div>
                {Pill}
              </div>
              <div className="ac-bd">
                {justTurnedOn && <Banner kind="ok"><b>Two-step verification is on.</b> Your next sign-in will ask for a code.</Banner>}
                <div className="ac-btns">
                  <button type="button" className="aa-btn danger" onClick={() => { setJustTurnedOn(false); setMode("off-password"); }}>Turn off</button>
                </div>
              </div>
              <div className="ac-ft"><Lock size={15} /> Turning it off asks for your password.</div>
            </section>
          )}

          {/* ── Two-step: off, the code was sent ── */}
          {!enabled && mode === "code" && (
            <section className="ac-card">
              <div className="ac-hd">
                <div><h2>Two-step verification</h2><p>We sent a 6-digit code to <b>{masked}</b>. It works for 10 minutes.</p></div>
                {Pill}
              </div>
              <form className="ac-bd" onSubmit={confirm}>
                {error && <Banner kind="err"><b>{error.split(".")[0]}.</b> {error.split(".").slice(1).join(".").trim()}</Banner>}
                <CodeBoxes value={code} onChange={(v) => { setCode(v); if (error) setError(null); }} bad={!!error} disabled={busy} />
                <div className="ac-btns">
                  <button type="submit" className="aa-btn" disabled={busy || code.length !== 6 || !!error}>
                    {busy ? <><span className="aa-spin"><Loader2 size={16} /></span> Checking…</> : "Confirm and turn on"}
                  </button>
                  <button type="button" className="aa-btn ghost" onClick={reset} disabled={busy}>Cancel</button>
                </div>
                <p className="ac-resend">
                  {left > 0 ? <>Resend code in {clock(left)}</> : <button type="button" onClick={sendCode} disabled={busy}>Resend code</button>}
                </p>
              </form>
            </section>
          )}

          {/* ── Two-step: off ── */}
          {!enabled && mode !== "code" && (
            <section className="ac-card">
              <div className="ac-hd">
                <div><h2>Two-step verification</h2><p>Add a second step at sign-in, so a stolen password alone can&apos;t open the admin.</p></div>
                {Pill}
              </div>
              <div className="ac-bd">
                <ol className="ac-steps">
                  <li><em>1</em><span>You sign in with your email and password, as now.</span></li>
                  <li><em>2</em><span>We email a 6-digit code to <b>{masked}</b>.</span></li>
                  <li><em>3</em><span>You type the code, and you are in. Takes about 10 seconds.</span></li>
                </ol>
                {error && <Banner kind="err"><b>{error}</b></Banner>}
                <div className="ac-btns">
                  <button type="button" className="aa-btn" onClick={sendCode} disabled={busy}>
                    {busy ? <><span className="aa-spin"><Loader2 size={16} /></span> Sending the code…</> : <><ShieldCheck size={16} /> Turn on two-step verification</>}
                  </button>
                </div>
              </div>
            </section>
          )}

          <section className="ac-card">
            <div className="ac-hd"><h2>Your account</h2></div>
            <div className="ac-rows">
              <div className="ac-row"><span>Name</span><b>{user.name}</b></div>
              <div className="ac-row"><span>Email</span><b>{user.email}</b></div>
              <div className="ac-row"><span>Role</span><b>{ROLE_TITLES[user.role] ?? user.role}</b></div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
