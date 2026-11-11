import { useState } from "react";
import { Loader2 } from "lucide-react";

const G = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
  </svg>
);

export default function Login({ embedded }) {
  const [busy, setBusy] = useState(false);
  const signIn = () => {
    setBusy(true);
    // REMINDER: DO NOT HARDCODE THE URL, OR ADD ANY FALLBACKS OR REDIRECT URLS, THIS BREAKS THE AUTH
    const redirectUrl = window.location.origin + "/kalshi";
    window.location.href = `https://auth.emergentagent.com/?redirect=${encodeURIComponent(redirectUrl)}`;
  };
  return (
    <div data-testid="login-page" className={embedded ? "py-6" : "min-h-screen bg-[#121212] flex items-center px-6"}>
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-800 bg-[#181818] p-8 sm:p-10 scan-fade-in">
        <img src="/logo.png" alt="Kalshi Combo Scanner logo" className="h-10 w-10 rounded" />
        <h1 className="mt-6 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">Kalshi Combo Scanner</h1>
        <p className="mt-3 text-sm text-slate-400">Sign in with Google to link your Kalshi account and place combo bets right from the site. Everything else works without an account.</p>
        <button data-testid="google-signin-btn" onClick={signIn} disabled={busy}
          className="mt-8 flex w-full items-center justify-center gap-3 h-12 rounded-xl bg-white text-slate-950 font-semibold hover:bg-slate-200 hover:-translate-y-0.5 transition-[background-color,transform] disabled:opacity-70">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <G />} Continue with Google
        </button>
      </div>
    </div>
  );
}
