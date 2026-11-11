import { useState } from "react";
import { Loader2 } from "lucide-react";
import { login, register, forgotPassword, resetPassword, errMsg } from "../lib/api";

const input = "w-full h-11 rounded-xl border border-slate-700 bg-[#0E0E0E] px-3.5 text-sm text-white outline-none focus:border-white transition-colors placeholder:text-slate-600";

const Field = ({ label, ...p }) => (
  <label className="block space-y-1.5">
    <span className="text-xs font-semibold text-slate-400">{label}</span>
    <input className={input} {...p} />
  </label>
);

const COPY = {
  signin: ["Sign in", "Sign in to scan Kalshi combos and track your bets."],
  signup: ["Create account", "Make an account with your email to save your bets and link Kalshi."],
  forgot: ["Reset password", "Enter your email and we'll send you a link to choose a new password."],
  reset: ["Choose a new password", "Pick a new password for your account."],
};

export default function Login({ onSignedIn, embedded }) {
  const token = new URLSearchParams(window.location.search).get("token");
  const [mode, setMode] = useState(window.location.pathname === "/reset-password" && token ? "reset" : "signin");
  const [f, setF] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const go = (m) => { setMode(m); setError(""); setNotice(""); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "signin") onSignedIn(await login({ email: f.email, password: f.password }));
      else if (mode === "signup") {
        const r = await register({ name: f.name, email: f.email, password: f.password });
        if (r.claim_sent) setNotice("This email already has an account here. We emailed you a link to set its password, so your bets and Kalshi link stay with it.");
        else onSignedIn(r);
      } else if (mode === "forgot") {
        await forgotPassword({ email: f.email });
        setNotice("If that email has an account, a reset link is on its way. Check your inbox.");
      } else {
        const u = await resetPassword({ token, password: f.password });
        window.history.replaceState({}, "", "/kalshi");
        onSignedIn(u);
      }
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const [title, sub] = COPY[mode];
  return (
    <div data-testid="login-page" className={embedded ? "py-6" : "min-h-screen bg-[#121212] flex items-center px-6 py-10"}>
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-800 bg-[#181818] p-8 sm:p-10 scan-fade-in">
        <img src="/logo.png" alt="Kalshi Combo Scanner logo" className="h-10 w-10 rounded" />
        <h1 data-testid="auth-title" className="mt-6 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">{title}</h1>
        <p className="mt-2 text-sm text-slate-400">{sub}</p>
        <form data-testid={`auth-form-${mode}`} onSubmit={submit} className="mt-7 space-y-4">
          {mode === "signup" && <Field label="Name" data-testid="auth-name-input" value={f.name} onChange={set("name")} placeholder="Your name" autoComplete="name" />}
          {mode !== "reset" && <Field label="Email" data-testid="auth-email-input" type="email" required value={f.email} onChange={set("email")} placeholder="you@email.com" autoComplete="email" />}
          {mode !== "forgot" && (
            <Field label={mode === "reset" ? "New password" : "Password"} data-testid="auth-password-input" type="password" required minLength={mode === "signin" ? 1 : 8}
              value={f.password} onChange={set("password")} placeholder={mode === "signin" ? "Your password" : "At least 8 characters"}
              autoComplete={mode === "signin" ? "current-password" : "new-password"} />
          )}
          {mode === "signin" && (
            <button type="button" data-testid="auth-forgot-link" onClick={() => go("forgot")} className="-mt-1 text-xs text-slate-400 hover:text-white transition-colors">Forgot password?</button>
          )}
          {error && <p data-testid="auth-error" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
          {notice && <p data-testid="auth-notice" className="rounded-lg border border-[#00D992]/30 bg-[#00D992]/10 px-3 py-2 text-sm text-[#7ff0c6]">{notice}</p>}
          <button data-testid="auth-submit-btn" disabled={busy}
            className="flex w-full items-center justify-center gap-2 h-12 rounded-xl bg-white text-slate-950 font-semibold hover:bg-slate-200 hover:-translate-y-0.5 transition-[background-color,transform] disabled:opacity-70">
            {busy && <Loader2 className="h-5 w-5 animate-spin" />}{mode === "forgot" ? "Send reset link" : mode === "reset" ? "Save password" : title}
          </button>
        </form>
        <div className="mt-6 text-center text-sm text-slate-400">
          {mode === "signin" ? (
            <>New here? <button data-testid="auth-to-signup" onClick={() => go("signup")} className="font-semibold text-white hover:underline">Create an account</button></>
          ) : (
            <>Have an account? <button data-testid="auth-to-signin" onClick={() => go("signin")} className="font-semibold text-white hover:underline">Sign in</button></>
          )}
        </div>
      </div>
    </div>
  );
}
