"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowBigUpDash, ArrowLeft, ArrowRight, Check, CircleAlert, Clock, ExternalLink, Eye, EyeOff, Info, KeyRound, Loader2, Lock, Mail, MailCheck, ShieldCheck, X } from "lucide-react";
import { AlbizLogo } from "./admin-components";
import { checkPassword, COMMON_PASSWORD_MESSAGE } from "@/lib/password-policy";
import "./auth.css";

/**
 * The admin's own sign-in screens, as approved in preview v5: sign in, the emailed code (only for
 * admins who turned two-step on), the paused screen, forgot password, link sent, and the screen
 * that sets a new password from the emailed link.
 */

type Json = Record<string, any>;

export async function post(url: string, body: Json): Promise<{ status: number; data: Json }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  } catch {
    return { status: 0, data: { error: "Connection error. Check your internet and try again." } };
  }
}

export const maskEmail = (email: string) => {
  const [name, domain] = email.split("@");
  return domain ? `${name.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(name.length - 1, 6)))}@${domain}` : "your email";
};

// ─── Pieces ──────────────────────────────────────────────────────────────────────

function Shell({ badge, websiteUrl, children }: { badge: ReactNode; websiteUrl: string; children: ReactNode }) {
  return (
    <div className="aa aa-stage">
      <div className="aa-top"><AlbizLogo size={20} />Albiz <span>Admin</span></div>
      <div className="aa-mark" aria-hidden><AlbizLogo size={420} /></div>
      <div className="aa-cardw">
        <div className="aa-card">
          <div className="aa-body">
            <div className="aa-tile">
              <AlbizLogo size={34} />
              <span className="aa-badge">{badge}</span>
            </div>
            {children}
          </div>
          <div className="aa-foot">
            Not an admin?{" "}
            <a href={websiteUrl || "/"}>Back to the website <ExternalLink size={13} /></a>
          </div>
        </div>
        <div className="aa-assure"><Lock size={13} /><span>Secure area for Albiz administrators only.</span></div>
      </div>
    </div>
  );
}

const Badge = {
  shield: <ShieldCheck size={13} strokeWidth={2.4} />,
  lock: <Lock size={13} strokeWidth={2.4} />,
  mail: <Mail size={13} strokeWidth={2.4} />,
  key: <KeyRound size={13} strokeWidth={2.4} />,
  clock: <Clock size={13} strokeWidth={2.4} />,
};

export function Banner({ kind, children }: { kind: "ok" | "err" | "info"; children: ReactNode }) {
  const Icon = kind === "err" ? CircleAlert : kind === "ok" ? MailCheck : Info;
  return (
    <div className={`aa-banner ${kind}`} role={kind === "err" ? "alert" : "status"}>
      <Icon size={17} />
      <div>{children}</div>
    </div>
  );
}

export function Field(props: {
  id: string; label: string; icon: ReactNode; type?: string; value: string; onChange: (v: string) => void; placeholder: string;
  autoComplete?: string; autoFocus?: boolean; aside?: ReactNode; bad?: boolean; disabled?: boolean; hint?: ReactNode;
  reveal?: { shown: boolean; toggle: () => void }; onKeyEvent?: (e: KeyboardEvent<HTMLInputElement>) => void; inputMode?: "email" | "text";
}) {
  return (
    <div className="aa-field">
      <div className="aa-lrow">
        <label className="aa-label" htmlFor={props.id}>{props.label}</label>
        {props.aside}
      </div>
      <div className={`aa-input${props.bad ? " bad" : ""}${props.disabled ? " dis" : ""}`}>
        {props.icon}
        <input
          id={props.id}
          type={props.reveal ? (props.reveal.shown ? "text" : "password") : props.type ?? "text"}
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          placeholder={props.placeholder}
          autoComplete={props.autoComplete}
          autoFocus={props.autoFocus}
          disabled={props.disabled}
          inputMode={props.inputMode}
          aria-invalid={props.bad || undefined}
          onKeyDown={props.onKeyEvent}
          onKeyUp={props.onKeyEvent}
          spellCheck={false}
          autoCapitalize="none"
        />
        {props.reveal && (
          <button type="button" className="aa-eye" onClick={props.reveal.toggle} aria-label={props.reveal.shown ? "Hide password" : "Show password"}>
            {props.reveal.shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        )}
      </div>
      {props.hint}
    </div>
  );
}

function Submit({ busy, busyText, disabled, children }: { busy: boolean; busyText: string; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="submit" className={`aa-btn${busy ? " busy" : ""}`} disabled={busy || disabled}>
      {busy ? <><span className="aa-spin"><Loader2 size={17} /></span> {busyText}</> : children}
    </button>
  );
}

/** Six boxes that move on by themselves, take a pasted code, and use the phone's number pad. */
export function CodeBoxes({ value, onChange, bad, disabled }: { value: string; onChange: (v: string) => void; bad: boolean; disabled: boolean }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.padEnd(6, " ").split("");
  const focus = (i: number) => refs.current[Math.max(0, Math.min(5, i))]?.focus();

  const setAt = (i: number, text: string) => {
    const clean = text.replace(/\D/g, "");
    if (!clean) return;
    const next = value.slice(0, i) + clean;
    onChange(next.slice(0, 6));
    focus(i + clean.length);
  };
  const onKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (value[i]) onChange(value.slice(0, i) + value.slice(i + 1));
      else if (i > 0) { onChange(value.slice(0, i - 1) + value.slice(i)); focus(i - 1); }
    } else if (e.key === "ArrowLeft") focus(i - 1);
    else if (e.key === "ArrowRight") focus(i + 1);
  };
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!text) return;
    e.preventDefault();
    onChange(text);
    focus(text.length);
  };

  return (
    <div className={`aa-otp${bad ? " bad" : ""}`} role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d.trim()}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          autoFocus={i === 0}
          onChange={(e) => setAt(i, e.target.value)}
          onKeyDown={(e) => onKey(i, e)}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
        />
      ))}
    </div>
  );
}

/** Counts a number of seconds down from `seconds`; the count restarts when `restart` changes. */
export function useCountdown(seconds: number, restart: unknown) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    setLeft(seconds);
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) clearInterval(id);
    }, 500);
    return () => clearInterval(id);
  }, [seconds, restart]);
  return left;
}

export const clock = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

// ─── The paused screen ───────────────────────────────────────────────────────────

const R = 78;
const C = 2 * Math.PI * R;

function PausedScreen({ retryAfterSeconds, websiteUrl, onOpen, onReset }: { retryAfterSeconds: number; websiteUrl: string; onOpen: () => void; onReset: () => void }) {
  // Set once, so the ring empties from full over the pause and a clock change cannot move it.
  const [deadline] = useState(() => Date.now() + retryAfterSeconds * 1000);
  const total = retryAfterSeconds;
  const [left, setLeft] = useState(retryAfterSeconds);
  useEffect(() => {
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining === 0) { clearInterval(id); onOpen(); }
    }, 500);
    return () => clearInterval(id);
  }, [deadline, onOpen]);

  const tryAt = new Date(deadline).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return (
    <Shell badge={Badge.lock} websiteUrl={websiteUrl}>
      <h1>Sign-in is paused</h1>
      <p className="aa-lead">There were too many wrong passwords in a row. This protects the account, and it opens again by itself.</p>
      <div className="aa-pause" role="timer" aria-live="off">
        <div className="aa-ring">
          <svg viewBox="0 0 176 176" fill="none" aria-hidden>
            <circle className="track" cx="88" cy="88" r={R} strokeWidth="8" />
            <circle className="prog" cx="88" cy="88" r={R} strokeWidth="8" strokeLinecap="round" strokeDasharray={C.toFixed(1)} strokeDashoffset={(C * (1 - Math.min(1, left / Math.max(1, total)))).toFixed(1)} />
          </svg>
          <div className="mid">
            <div className="t">{clock(left)}</div>
            <div className="u">{left >= 60 ? "minutes left" : "seconds left"}</div>
          </div>
        </div>
        <div className="aa-until"><Clock size={14} /><span>Try again at <b>{tryAt}</b></span></div>
      </div>
      <button type="button" className="aa-btn ghost" onClick={onReset}><KeyRound size={15} /> Reset your password</button>
      <div className="aa-why">The form comes back on its own when the timer ends. No need to refresh.</div>
    </Shell>
  );
}

// ─── Sign in, code, forgot, sent ─────────────────────────────────────────────────

export type SignInNotice = "ended" | "reset-done" | null;

export function AdminSignIn({ websiteUrl, notice, startOnForgot, onSignedIn }: { websiteUrl: string; notice: SignInNotice; startOnForgot?: boolean; onSignedIn: () => void }) {
  type Screen = "signin" | "code" | "paused" | "forgot" | "sent";
  const [screen, setScreen] = useState<Screen>(startOnForgot ? "forgot" : "signin");
  const [shownNotice, setShownNotice] = useState<SignInNotice | "unlocked">(notice);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [caps, setCaps] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState("");
  const [maskedEmail, setMaskedEmail] = useState("");
  const [code, setCode] = useState("");
  const [codeBad, setCodeBad] = useState(false);
  const [retryAfter, setRetryAfter] = useState(0);
  const [resendRound, setResendRound] = useState(0);
  const resendIn = useCountdown(60, `${screen}:${resendRound}`);

  const reset = (to: Screen) => { setScreen(to); setError(null); setCodeBad(false); setCode(""); };

  const capsEvent = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setShownNotice(null);
    const { status, data } = await post("/api/admin/auth/sign-in", { email: email.trim(), password });
    setBusy(false);
    if (status === 200 && data.next === "done") return onSignedIn();
    if (status === 200 && data.next === "code") {
      setChallenge(data.challenge);
      setMaskedEmail(data.maskedEmail);
      setResendRound((n) => n + 1);
      reset("code");
      if (!data.emailSent) setError("We could not send the code just now. Wait a minute, then choose Resend code.");
      return;
    }
    if (status === 429 && data.reason === "paused") {
      setRetryAfter(Math.max(1, data.retryAfterSeconds ?? 60));
      setPassword("");
      return reset("paused");
    }
    if (status === 429) return setError(data.error ?? "Too many tries. Wait a few minutes, then try again.");
    if (status === 401) {
      const left = typeof data.triesLeft === "number" ? data.triesLeft : null;
      setError(`Incorrect email or password.${left ? ` ${left} ${left === 1 ? "try" : "tries"} left before sign-in is paused for a few minutes.` : ""}`);
      return;
    }
    setError(data.error ?? "Something went wrong. Try again.");
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (busy || code.length !== 6) return;
    setBusy(true);
    setError(null);
    const { status, data } = await post("/api/admin/auth/code", { challenge, code });
    setBusy(false);
    if (status === 200) return onSignedIn();
    setCodeBad(true);
    setError(status === 429 ? "Too many wrong codes. Wait a few minutes, or go back and sign in again." : status === 0 ? data.error : "That code is not right or has expired.");
  }

  async function resend() {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    const { data } = await post("/api/admin/auth/resend", { challenge });
    setBusy(false);
    setResendRound((n) => n + 1);
    setCode("");
    setCodeBad(false);
    setError(data.emailSent === false ? "We could not send another code yet. Wait a few minutes and try again." : null);
  }

  async function submitForgot(e: FormEvent) {
    e.preventDefault();
    if (busy || !email.trim()) return;
    setBusy(true);
    setError(null);
    const { status, data } = await post("/api/admin/auth/forgot-password", { email: email.trim() });
    setBusy(false);
    if (status === 200) { setResendRound((n) => n + 1); return reset("sent"); }
    setError(status === 429 ? "Too many requests. Try again in a few minutes." : data.error ?? "Something went wrong. Try again.");
  }

  async function sendAgain() {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    await post("/api/admin/auth/forgot-password", { email: email.trim() });
    setBusy(false);
    setResendRound((n) => n + 1);
  }

  const openAgain = useCallback(() => { setShownNotice("unlocked"); setScreen("signin"); }, []);
  const backToSignIn = () => { setShownNotice(null); reset("signin"); };

  const notes = useMemo(() => {
    if (shownNotice === "ended") return <Banner kind="info"><b>You were signed out.</b><span className="sm">Your session has ended. Sign in again to continue.</span></Banner>;
    if (shownNotice === "reset-done") return <Banner kind="ok"><b>Password changed.</b><span className="sm">You were signed out on every device. Sign in with your new password.</span></Banner>;
    if (shownNotice === "unlocked") return <Banner kind="ok"><b>You can sign in again.</b><span className="sm">Take your time and check the password.</span></Banner>;
    return null;
  }, [shownNotice]);

  if (screen === "paused") {
    return <PausedScreen retryAfterSeconds={retryAfter} websiteUrl={websiteUrl} onOpen={openAgain} onReset={() => reset("forgot")} />;
  }

  if (screen === "code") {
    return (
      <Shell badge={Badge.mail} websiteUrl={websiteUrl}>
        <form onSubmit={submitCode} noValidate>
          <h1>Check your email</h1>
          <p className="aa-lead">We sent a 6-digit code to <b>{maskedEmail}</b>.<br />It works for 10 minutes.</p>
          {error && <Banner kind="err">{error}</Banner>}
          <CodeBoxes value={code} onChange={(v) => { setCode(v); setCodeBad(false); setError(null); }} bad={codeBad} disabled={busy} />
          <Submit busy={busy} busyText="Verifying…" disabled={code.length !== 6 || codeBad}>Verify and sign in</Submit>
          <div className="aa-center">
            {resendIn > 0 ? <span className="aa-mut">Resend code in {Math.floor(resendIn / 60)}:{String(resendIn % 60).padStart(2, "0")}</span> : <button type="button" className="aa-link" onClick={resend}><b>Resend code</b></button>}
          </div>
          <div className="aa-center" style={{ marginTop: 10 }}>
            <button type="button" className="aa-link" onClick={backToSignIn}><ArrowLeft size={14} />Use a different account</button>
          </div>
        </form>
      </Shell>
    );
  }

  if (screen === "forgot") {
    return (
      <Shell badge={Badge.key} websiteUrl={websiteUrl}>
        <form onSubmit={submitForgot} noValidate>
          <h1>Forgot your password?</h1>
          <p className="aa-lead">Enter your admin email. We&apos;ll send a link to set a new password.</p>
          {error && <Banner kind="err">{error}</Banner>}
          <Field id="aa-forgot-email" label="Email" icon={<Mail size={17} />} type="email" inputMode="email" value={email} onChange={setEmail} placeholder="you@example.com" autoComplete="email" autoFocus />
          <Submit busy={busy} busyText="Sending…" disabled={!email.trim()}>Send reset link <ArrowRight size={16} /></Submit>
          <div className="aa-center"><button type="button" className="aa-link" onClick={backToSignIn}><ArrowLeft size={14} />Back to sign in</button></div>
        </form>
      </Shell>
    );
  }

  if (screen === "sent") {
    return (
      <Shell badge={Badge.mail} websiteUrl={websiteUrl}>
        <h1>Check your email</h1>
        <p className="aa-lead">If an admin account exists for <b>{maskEmail(email.trim().toLowerCase())}</b>, we sent a link to set a new password.<br />It works for 1 hour, one time.</p>
        <Banner kind="info"><b>Nothing yet?</b><span className="sm">Check your spam folder, or send it again in a minute.</span></Banner>
        <button type="button" className="aa-btn ghost" onClick={backToSignIn}><ArrowLeft size={14} />Back to sign in</button>
        <div className="aa-center">
          {resendIn > 0 ? <span className="aa-mut">Send again in {Math.floor(resendIn / 60)}:{String(resendIn % 60).padStart(2, "0")}</span> : <button type="button" className="aa-link" onClick={sendAgain}><b>Send again</b></button>}
        </div>
      </Shell>
    );
  }

  const bad = !!error;
  return (
    <Shell badge={Badge.shield} websiteUrl={websiteUrl}>
      <form onSubmit={submitPassword} noValidate>
        <h1>Welcome back</h1>
        <p className="aa-lead">Sign in to the Albiz admin console</p>
        {error ? <Banner kind="err"><b>That didn&apos;t work.</b><span className="sm">{error}</span></Banner> : notes}
        <Field id="aa-email" label="Email" icon={<Mail size={17} />} type="email" inputMode="email" value={email} onChange={(v) => { setEmail(v); setError(null); }} placeholder="you@example.com" autoComplete="username" autoFocus bad={bad} disabled={busy} />
        <Field
          id="aa-password" label="Password" icon={<Lock size={17} />} value={password} onChange={(v) => { setPassword(v); setError(null); }}
          placeholder="Enter your password" autoComplete="current-password" bad={bad} disabled={busy}
          reveal={{ shown: showPw, toggle: () => setShowPw((s) => !s) }} onKeyEvent={capsEvent}
          aside={<button type="button" className="aa-aside" onClick={() => reset("forgot")}>Forgot password?</button>}
          hint={caps ? <div className="aa-hint"><ArrowBigUpDash size={14} />Caps Lock is on</div> : null}
        />
        <Submit busy={busy} busyText="Signing in…" disabled={!email.trim() || !password}>Sign in <ArrowRight size={16} /></Submit>
      </form>
    </Shell>
  );
}

// ─── Set a new password (from the emailed link) ──────────────────────────────────

const Rule = ({ state, children }: { state: "" | "ok" | "no"; children: ReactNode }) => (
  <li className={state}><span className="dot">{state === "no" ? <X size={11} strokeWidth={3.2} /> : <Check size={11} strokeWidth={3.2} />}</span>{children}</li>
);

export function AdminResetPassword({ token, websiteUrl }: { token: string | null; websiteUrl: string }) {
  const [link, setLink] = useState<"checking" | "good" | "expired">(token ? "checking" : "expired");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    post("/api/admin/auth/reset-password", { token }).then(({ status, data }) => {
      if (live) setLink(status === 200 && data.valid ? "good" : "expired");
    });
    return () => { live = false; };
  }, [token]);

  const longEnough = password.length >= 8;
  const notCommon = password.length > 0 && checkPassword(password) !== COMMON_PASSWORD_MESSAGE;
  const matches = confirm.length > 0 && confirm === password;
  const ready = longEnough && notCommon && matches;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy || !token) return;
    setBusy(true);
    setError(null);
    const { status, data } = await post("/api/admin/auth/reset-password", { token, password });
    if (status === 200) { window.location.assign("/admin?reset=done"); return; }
    setBusy(false);
    if (data.reason === "link") return setLink("expired");
    setError(status === 429 ? "Too many attempts. Try again in a few minutes." : data.error ?? "Something went wrong. Try again.");
  }

  if (link === "checking") {
    return <Shell badge={Badge.key} websiteUrl={websiteUrl}><div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}><span className="aa-spin"><Loader2 size={22} /></span></div></Shell>;
  }

  if (link === "expired") {
    return (
      <Shell badge={Badge.clock} websiteUrl={websiteUrl}>
        <h1>This link has expired</h1>
        <p className="aa-lead">Reset links work for 1 hour and only once. This one was already used or is too old.</p>
        {/* Plain links on purpose: a full page load lets the admin layout read the address. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="aa-btn" href="/admin?forgot=1" style={{ textDecoration: "none" }}>Send me a new link <ArrowRight size={16} /></a>
        <div className="aa-center">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a className="aa-link" href="/admin"><ArrowLeft size={14} />Back to sign in</a>
        </div>
      </Shell>
    );
  }

  const pwState = (ok: boolean): "" | "ok" => (password && ok ? "ok" : "");
  return (
    <Shell badge={Badge.key} websiteUrl={websiteUrl}>
      <form onSubmit={submit} noValidate>
        <h1>Set a new password</h1>
        <p className="aa-lead">Use a password you don&apos;t use anywhere else.<br />You&apos;ll be signed out on every device.</p>
        {error && <Banner kind="err">{error}</Banner>}
        <Field id="aa-new" label="New password" icon={<Lock size={17} />} value={password} onChange={(v) => { setPassword(v); setError(null); }} placeholder="At least 8 characters" autoComplete="new-password" autoFocus bad={!!error} reveal={{ shown: show1, toggle: () => setShow1((s) => !s) }} />
        <Field id="aa-confirm" label="Confirm new password" icon={<Lock size={17} />} value={confirm} onChange={(v) => { setConfirm(v); setError(null); }} placeholder="Type it again" autoComplete="new-password" reveal={{ shown: show2, toggle: () => setShow2((s) => !s) }} />
        <ul className="aa-rules">
          <Rule state={pwState(longEnough)}>At least 8 characters</Rule>
          <Rule state={pwState(notCommon)}>Not a common password</Rule>
          <Rule state={confirm && !matches ? "no" : matches ? "ok" : ""}>Both passwords match</Rule>
        </ul>
        <Submit busy={busy} busyText="Saving…" disabled={!ready}>Save new password <ArrowRight size={16} /></Submit>
      </form>
    </Shell>
  );
}
