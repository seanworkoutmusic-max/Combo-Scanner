import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Check, ClipboardList } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "../ui/dialog";
import { PlayerPhoto } from "./PlayerPhoto";
import { fmtAmerican, probToAmerican, kalshiFee } from "../../lib/ev";
import { useApp } from "../../lib/appContext";

const odds = (p) => (p == null ? "—" : fmtAmerican(probToAmerican(p)));
const money = (v) => `$${v.toFixed(2)}`;
const QUICK = [5, 10, 25, 50];

const Stat = ({ label, children, testid }) => (
  <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
    <div className="text-[10px] font-semibold uppercase tracking-widest text-slate-500">{label}</div>
    <div data-testid={testid} className="mt-0.5 font-mono text-lg font-bold text-white">{children}</div>
  </div>
);

const Liquidity = ({ ladder }) => (
  <div data-testid="bet-dialog-liquidity" className="space-y-1.5">
    <div className="flex items-center justify-between text-xs">
      <span className="font-semibold text-slate-300">Kalshi liquidity</span>
      <span className="text-slate-500">{ladder?.length ? `${ladder.length} market maker${ladder.length > 1 ? "s" : ""} quoting` : "Checked live when you place"}</span>
    </div>
    {ladder?.slice(0, 3).map((q, i) => (
      <div key={i} data-testid={`bet-dialog-maker-${i + 1}`} className="flex items-center justify-between rounded-lg border border-slate-800 px-3 py-1.5 font-mono text-xs">
        <span className="text-white">{odds(q.price)}</span>
        <span className="text-slate-400">{q.contracts ? `$${(q.contracts * q.price).toFixed(2)}` : "—"}</span>
      </div>
    ))}
    {ladder?.length > 0 && <p className="text-[10px] text-slate-500">Dollar size each maker quoted at that price on the last scan. Makers re-quote your exact amount when you place.</p>}
  </div>
);

const Line = ({ label, children, testid, strong }) => (
  <div className="flex items-center justify-between py-2 border-t border-slate-800 first:border-t-0">
    <span className="text-sm text-slate-400">{label}</span>
    <span data-testid={testid} className={`font-mono ${strong ? "text-base font-bold text-[#00D992]" : "text-sm font-semibold text-white"}`}>{children}</span>
  </div>
);

const Receipt = ({ r, play, onClose }) => {
  const [tracked, setTracked] = useState(false);
  const [saving, setSaving] = useState(false);
  const filled = r.status === "executed";
  const track = async () => { setSaving(true); setTracked(await play.track(r)); setSaving(false); };
  return (
    <div data-testid="bet-receipt" className="space-y-4 scan-fade-in">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-[#00D992] text-black"><Check className="h-4 w-4" /></span>
        <span data-testid="bet-receipt-status" className="font-bold text-white">{filled ? "Bet filled on Kalshi" : "Order accepted, finishing on Kalshi"}</span>
      </div>
      <div className="rounded-xl border border-slate-800 bg-[#0E0E0E] px-4 py-1">
        <Line label="Contracts" testid="bet-receipt-contracts">{r.contracts.toFixed(2)}</Line>
        <Line label="Odds" testid="bet-receipt-odds">{odds(r.price)}</Line>
        <Line label="Cost" testid="bet-receipt-cost">{money(r.cost)}</Line>
        <Line label="Pays if it hits" testid="bet-receipt-payout" strong>{money(r.contracts)}</Line>
        <Line label="Profit" testid="bet-receipt-profit">{money(Math.max(r.contracts - r.cost, 0))}</Line>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button data-testid="bet-receipt-track" onClick={track} disabled={tracked || saving}
          className={`flex items-center justify-center gap-2 h-11 rounded-xl text-sm font-semibold transition-colors ${tracked ? "bg-white/10 text-[#00D992]" : "bg-white text-black hover:bg-slate-200"} disabled:cursor-default`}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : tracked ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}{tracked ? "In Bet Tracker" : "Add to Bet Tracker"}
        </button>
        <button data-testid="bet-receipt-done" onClick={onClose} className="h-11 rounded-xl border border-slate-600 text-sm font-semibold text-white hover:bg-white/[0.06] transition-colors">Done</button>
      </div>
      <a data-testid="bet-receipt-open-kalshi" href={play.url} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors">View on Kalshi <ExternalLink className="h-3 w-3" /></a>
    </div>
  );
};

// Simple bet slip: what you're betting, the Kalshi price, liquidity, amount and payout.
export const BetDialog = ({ play, onClose, onPlace, busy, receipt }) => {
  const { user, betAmount, setBetAmount, goTo } = useApp();
  const [amt, setAmt] = useState(betAmount || "10");
  useEffect(() => { if (play) setAmt(betAmount || "10"); }, [play]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!play) return null;
  const dollars = Number(amt) || 0;
  const cost = play.price + kalshiFee(play.price);
  const payout = dollars > 0 ? dollars / cost : 0;
  const linked = user?.kalshi_linked;
  const place = () => { setBetAmount(amt); onPlace(dollars); };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="bet-dialog" className="grid-cols-1 w-[calc(100vw-1.5rem)] max-w-md rounded-2xl border-slate-800 bg-[#181818] p-5 sm:p-7 text-white">
        <div className="flex items-center gap-3 pr-6">
          <PlayerPhoto src={play.headshot} name={play.player} size={44} />
          <div className="min-w-0">
            <DialogTitle data-testid="bet-dialog-player" className="font-display text-2xl font-bold tracking-tight truncate">{play.player}</DialogTitle>
            <DialogDescription className="text-xs text-slate-400 truncate">{play.game}</DialogDescription>
          </div>
        </div>

        <div data-testid="bet-dialog-combo" className="flex flex-wrap gap-1.5">
          {play.legs.map((l) => <span key={l} className="rounded-md bg-white px-2 py-1 text-xs font-bold text-black">{l}</span>)}
        </div>

        {receipt ? <Receipt r={receipt} play={play} onClose={onClose} /> : (<>
        <div className="grid grid-cols-2 gap-2">
          <Stat label="Odds" testid="bet-dialog-odds">{odds(play.price)}</Stat>
          <Stat label="EV" testid="bet-dialog-ev"><span className={play.ev > 0 ? "text-emerald-400" : "text-slate-300"}>{play.ev == null ? "—" : `${play.ev > 0 ? "+" : ""}${(play.ev * 100).toFixed(1)}%`}</span></Stat>
        </div>
        {play.moved && <p data-testid="bet-dialog-moved" className="-mt-2 text-xs text-amber-300">Price moved since the scan. This is the new Kalshi price.</p>}

        <Liquidity ladder={play.ladder} />

        <div className="space-y-2">
          <div className="flex items-center gap-2 h-12 rounded-xl border border-slate-700 bg-[#0E0E0E] px-4 focus-within:border-white transition-colors">
            <span className="text-slate-500">$</span>
            <input data-testid="bet-dialog-amount" type="number" inputMode="decimal" min="1" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus
              className="min-w-0 flex-1 bg-transparent font-mono text-lg font-bold text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
            <span data-testid="bet-dialog-payout" className="shrink-0 text-sm text-slate-400">pays <span className="font-mono font-bold text-white">{money(payout)}</span></span>
          </div>
          <div className="flex gap-1.5">
            {QUICK.map((q) => (
              <button key={q} data-testid={`bet-dialog-quick-${q}`} onClick={() => setAmt(String(q))}
                className={`flex-1 h-8 rounded-lg border text-xs font-semibold transition-colors ${dollars === q ? "border-white bg-white text-black" : "border-slate-700 text-slate-300 hover:border-slate-500"}`}>${q}</button>
            ))}
          </div>
        </div>

        {linked ? (
          <button data-testid="bet-dialog-place" onClick={place} disabled={busy || !(dollars > 0)}
            className="flex w-full items-center justify-center gap-2 h-12 rounded-xl bg-[#00D992] font-semibold text-black hover:bg-[#00C483] hover:-translate-y-0.5 transition-[background-color,transform] disabled:opacity-60 disabled:hover:translate-y-0">
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Placing on Kalshi…</> : `Bet ${money(dollars)} to win ${money(Math.max(payout - dollars, 0))}`}
          </button>
        ) : (
          <button data-testid="bet-dialog-link" onClick={() => { onClose(); goTo("account"); }}
            className="w-full h-12 rounded-xl bg-white font-semibold text-slate-950 hover:bg-slate-200 transition-colors">Link Kalshi to bet from here</button>
        )}
        <a data-testid="bet-dialog-open-kalshi" href={play.url} target="_blank" rel="noopener noreferrer"
          className="-mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors">Open on Kalshi instead <ExternalLink className="h-3 w-3" /></a>
        </>)}
      </DialogContent>
    </Dialog>
  );
};
