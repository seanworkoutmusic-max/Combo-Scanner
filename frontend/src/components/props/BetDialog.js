import { useEffect, useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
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
        <span className="text-slate-400">Maker {i + 1}</span>
        <span className="text-white">{odds(q.price)}{q.contracts ? <span className="text-slate-400"> · ${(q.contracts * q.price).toFixed(2)}</span> : null}</span>
      </div>
    ))}
    {ladder?.length > 0 && <p className="text-[10px] text-slate-500">Dollar size each maker quoted at that price on the last scan. Makers re-quote your exact amount when you place.</p>}
  </div>
);

// Simple bet slip: what you're betting, the Kalshi price, liquidity, amount and payout.
export const BetDialog = ({ play, onClose, onPlace, busy }) => {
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

        <div className="grid grid-cols-3 gap-2">
          <Stat label="Odds" testid="bet-dialog-odds">{odds(play.price)}</Stat>
          <Stat label="Price" testid="bet-dialog-price">{(play.price * 100).toFixed(play.price < 0.1 ? 1 : 0)}¢</Stat>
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
            className="flex w-full items-center justify-center gap-2 h-12 rounded-xl bg-white font-semibold text-slate-950 hover:bg-slate-200 hover:-translate-y-0.5 transition-[background-color,transform] disabled:opacity-60 disabled:hover:translate-y-0">
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Placing on Kalshi…</> : `Bet ${money(dollars)} to win ${money(Math.max(payout - dollars, 0))}`}
          </button>
        ) : (
          <button data-testid="bet-dialog-link" onClick={() => { onClose(); goTo("account"); }}
            className="w-full h-12 rounded-xl bg-white font-semibold text-slate-950 hover:bg-slate-200 transition-colors">Link Kalshi to bet from here</button>
        )}
        <a data-testid="bet-dialog-open-kalshi" href={play.url} target="_blank" rel="noopener noreferrer"
          className="-mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors">Open on Kalshi instead <ExternalLink className="h-3 w-3" /></a>
      </DialogContent>
    </Dialog>
  );
};
