import KalshiPortfolio from "./KalshiPortfolio";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, LogOut, Unlink, Loader2 } from "lucide-react";
import { getKalshiAccount, linkKalshi, unlinkKalshi, logout, errMsg } from "../lib/api";
import { useApp } from "../lib/appContext";

const Field = ({ label, children }) => (
  <label className="block space-y-1.5"><span className="text-xs font-semibold uppercase tracking-widest text-slate-500">{label}</span>{children}</label>
);

const LinkForm = ({ onLinked }) => {
  const [keyId, setKeyId] = useState("");
  const [pem, setPem] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      onLinked(await linkKalshi({ key_id: keyId, private_key: pem }));
      toast.success("Kalshi account linked");
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  const input = "w-full rounded-lg border border-slate-700 bg-[#0E0E0E] px-3 py-2 font-mono text-sm text-white outline-none focus:border-white transition-colors";
  return (
    <form data-testid="kalshi-link-form" onSubmit={submit} className="space-y-4">
      <Field label="API key ID"><input data-testid="kalshi-key-id-input" value={keyId} onChange={(e) => setKeyId(e.target.value)} required minLength={8} className={input} placeholder="a1b2c3d4-..." /></Field>
      <Field label="Private key">
        <textarea data-testid="kalshi-private-key-input" value={pem} onChange={(e) => setPem(e.target.value)} required minLength={40} rows={6} className={input}
          placeholder="-----BEGIN RSA PRIVATE KEY-----" />
      </Field>
      <p className="text-xs text-slate-500">Create a key on kalshi.com → Account → API keys. It's checked against your Kalshi balance, then stored encrypted and only used for bets you tap.</p>
      <button data-testid="kalshi-link-btn" disabled={busy} className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-white text-sm font-bold text-black hover:bg-slate-200 disabled:opacity-60 transition-colors">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} Link Kalshi
      </button>
    </form>
  );
};

export default function Account() {
  const { user, setUser } = useApp();
  const [acct, setAcct] = useState(null);
  useEffect(() => { getKalshiAccount().then(setAcct).catch((e) => toast.error(errMsg(e))); }, []);
  const onLinked = (a) => { setAcct(a); setUser((u) => ({ ...u, kalshi_linked: true, kalshi_key_hint: a.kalshi_key_hint })); };
  const unlink = async () => {
    await unlinkKalshi();
    setAcct((a) => ({ ...a, kalshi_linked: false, balance: undefined }));
    setUser((u) => ({ ...u, kalshi_linked: false }));
    toast.success("Kalshi unlinked");
  };
  const signOut = async () => { await logout().catch(() => {}); setUser(null); };
  const linked = acct?.kalshi_linked;

  return (
    <div className="space-y-6">
      <div className="space-y-6 max-w-2xl">
      <h1 data-testid="account-title" className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">Account</h1>
      <div className="flex items-center gap-4 rounded-xl border border-slate-800 bg-[#181818] p-5">
        {user?.picture ? <img src={user.picture} alt="" className="h-12 w-12 rounded-full" /> : <div className="h-12 w-12 rounded-full bg-slate-700" />}
        <div className="min-w-0 flex-1">
          <div data-testid="account-name" className="font-semibold text-white truncate">{user?.name}</div>
          <div data-testid="account-email" className="text-sm text-slate-400 truncate">{user?.email}</div>
        </div>
        <button data-testid="logout-btn" onClick={signOut} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-600 text-sm font-semibold text-white hover:bg-white/[0.06] transition-colors">
          <LogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
      <div className="rounded-xl border border-slate-800 bg-[#181818] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-white">Kalshi account</div>
            <div data-testid="kalshi-link-status" className="text-sm text-slate-400">
              {!acct ? "Checking…" : linked ? `Linked · key ending ${acct.kalshi_key_hint}` : "Not linked. Bet buttons open Kalshi instead of placing the bet."}
            </div>
          </div>
          {linked && (
            <button data-testid="kalshi-unlink-btn" onClick={unlink} className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-600 text-sm font-semibold text-white hover:bg-white/[0.06] transition-colors">
              <Unlink className="h-4 w-4" /> Unlink
            </button>
          )}
        </div>
        {linked && (
          <div data-testid="kalshi-balance" className="font-mono text-2xl font-bold text-white">
            {acct.balance != null ? `$${acct.balance.toFixed(2)}` : <span className="text-sm text-red-400">{acct.balance_error}</span>}
            <span className="ml-2 text-xs font-sans font-normal text-slate-500">available on Kalshi</span>
          </div>
        )}
        {acct && !linked && <LinkForm onLinked={onLinked} />}
      </div>
      </div>
      {linked && <div className="pt-4"><KalshiPortfolio /></div>}
    </div>
  );
}
