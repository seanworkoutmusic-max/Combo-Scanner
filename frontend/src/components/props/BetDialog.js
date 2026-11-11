import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Check, ClipboardList } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "../ui/dialog";
import { PlayerPhoto } from "./PlayerPhoto";
import { fmtAmerican, probToAmerican, kalshiFee } from "../../lib/ev";
import { useApp } from "../../lib/appContext";

const odds = (p) => (p == null ? "—" : fmtAmerican(probToAmerican(p)));
const money = (v) => `$${v.toFixed(2)}`;
const QUICK = [5, 10, 25, 50];

const ago = (t) => { const s = Math.max(0, Math.round(Date.now() / 1000 - t)); return s < 60 ? `${s}s ago` : `${Math.round(s / 60)}m ago`; };
const cents = (p) => `${(p * 100).toFixed(1)}¢`;

const Legs = ({ legs }) => (
  <div data-testid="bet-dialog-combo" className="rounded-xl border border-slate-800">
    {legs.map((l, i) => (
      <div key={i} className="flex items-center justify-between px-4 py-3 border-t border-slate-800 first:border-t-0">
        <span className="text-sm text-white"><span className="mr-3 text-[11px] font-semibold uppercase text-slate-500">Leg {i + 1}</span>{l.market}</span>
        <span className="font-mono text-sm font-bold text-white">{l.threshold}+</span>
      </div>
    ))}
  </div>
);

const PriceCards = ({ play }) => (
  <div className="grid grid-cols-2 gap-2.5">
    <div className="rounded-xl bg-white/[0.05] px-4 py-3">
      <div className="text-xs text-slate-400">Kalshi price</div>
      <div data-testid="bet-dialog-odds" className="mt-1 font-mono text-2xl font-bold text-white">{odds(play.price)}</div>
      <div className="text-xs text-slate-500">{(play.price * 100).toFixed(1)}% implied</div>
    </div>
    <div className={`rounded-xl px-4 py-3 ${play.ev > 0 ? "bg-[#00D992]/10" : "bg-white/[0.05]"}`}>
      <div className="text-xs text-slate-400">Expected value</div>
      <div data-testid="bet-dialog-ev" className={`mt-1 font-mono text-2xl font-bold ${play.ev > 0 ? "text-[#00D992]" : "text-slate-300"}`}>
        {play.ev == null ? "—" : `${play.ev > 0 ? "+" : ""}${(play.ev * 100).toFixed(1)}%`}
      </div>
      <div className="text-xs text-slate-500">{play.fair ? `Fair ≈ ${odds(play.fair)} (${(play.fair * 100).toFixed(1)}%)` : "No fair price"}</div>
    </div>
  </div>
);

const BestBooks = ({ books }) => books?.length > 0 && (
  <div data-testid="bet-dialog-books" className="flex items-center justify-between gap-3 text-sm">
    <span className="shrink-0 whitespace-nowrap text-slate-400">Best sportsbook</span>
    <span className="truncate text-slate-400">{books.slice(0, 2).map(([l, v], i) => (
      <span key={l}>{i > 0 && " · "}<span className={i === 0 ? "font-mono font-bold text-white" : "font-mono"}>{fmtAmerican(v)}</span> {l}</span>
    ))}</span>
  </div>
);

const OrderBook = ({ ladder, fetchedAt, fair }) => {
  const rows = [...(ladder || [])].slice(0, 3).reverse();
  const max = Math.max(...rows.map((q) => q.contracts * q.price), 0.01);
  return (
    <div data-testid="bet-dialog-liquidity" className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-sm font-bold text-white">Order book</span>
        <span className="text-slate-500">{ladder?.length ? `${ladder.length} maker${ladder.length > 1 ? "s" : ""}${fetchedAt ? ` · quoted ${ago(fetchedAt)}` : ""}` : "Quoted live when you place"}</span>
      </div>
      {rows.length > 0 && (
        <div className="rounded-xl border border-slate-800 overflow-hidden font-mono text-sm">
          <div className="grid grid-cols-3 px-3.5 py-2 text-xs font-sans text-slate-400"><span>Price</span><span className="text-right">Contracts</span><span className="text-right">Total</span></div>
          {rows.map((q, i) => {
            const total = q.contracts * q.price;
            return (
              <div key={i} data-testid={`bet-dialog-book-row-${i}`} className="relative grid grid-cols-3 px-3.5 py-2 border-t border-slate-900">
                <div className="absolute inset-y-0.5 left-0 rounded-r bg-red-500/20" style={{ width: `${(total / max) * 100}%` }} />
                <span className="relative text-red-400">{odds(q.price)}</span>
                <span className="relative text-right text-slate-300">{q.contracts.toFixed(2)}</span>
                <span className="relative text-right text-white">{money(total)}</span>
              </div>
            );
          })}
          <div className="flex items-center justify-between px-3.5 py-2 border-t border-slate-900 font-sans text-xs">
            <span className="font-semibold text-red-400">Asks</span>
            <span className="text-slate-500">Best ask {cents(ladder[0].price)}{fair ? ` · Fair ${cents(fair)}` : ""}</span>
          </div>
        </div>
      )}
    </div>
  );
};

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
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : tracked ? <Check className="h-4 w-4" /> : <ClipboardList className="h-4 w-4" />}{tracked ? "In Your Bets" : "Add to Your Bets"}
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
  const bestTotal = play.ladder?.[0] ? play.ladder[0].contracts * (play.ladder[0].price + kalshiFee(play.ladder[0].price)) : 0;

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="bet-dialog" className="grid-cols-1 w-[calc(100vw-1.5rem)] max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border-slate-800 bg-[#141414] p-5 sm:p-6 gap-4 text-white">
        <div className="flex items-center gap-3 pr-6 pb-4 border-b border-slate-800">
          <PlayerPhoto src={play.headshot} name={play.player} size={44} />
          <div className="min-w-0">
            <DialogTitle data-testid="bet-dialog-player" className="font-display text-xl font-bold tracking-tight truncate">{play.player}</DialogTitle>
            <DialogDescription className="text-xs text-slate-400 truncate">{play.game} · {play.legsDetail.length}-leg SGP</DialogDescription>
          </div>
        </div>
        {receipt ? <Receipt r={receipt} play={play} onClose={onClose} /> : (<>
        <Legs legs={play.legsDetail} />
        <PriceCards play={play} />
        {play.moved && <p data-testid="bet-dialog-moved" className="-mt-2 text-xs text-amber-300">Price moved since the scan. This is the new Kalshi price.</p>}
        <BestBooks books={play.books} />
        <OrderBook ladder={play.ladder} fetchedAt={play.fetchedAt} fair={play.fair} />

        <div className="space-y-2">
          <div className="text-sm font-bold text-white">Stake</div>
          <div className="flex items-center gap-2 h-14 rounded-xl border border-slate-700 bg-[#0E0E0E] px-4 focus-within:border-white transition-colors">
            <span className="text-lg text-slate-500">$</span>
            <input data-testid="bet-dialog-amount" type="number" inputMode="decimal" min="1" value={amt} onChange={(e) => setAmt(e.target.value)} autoFocus
              className="min-w-0 flex-1 bg-transparent font-mono text-xl font-bold text-white outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
          </div>
          <div className="grid grid-cols-4 gap-2">
            {QUICK.map((q) => (
              <button key={q} data-testid={`bet-dialog-quick-${q}`} onClick={() => setAmt(String(q))}
                className={`h-10 rounded-xl border text-sm font-semibold transition-colors ${dollars === q ? "border-white bg-white/10 text-white" : "border-slate-800 bg-white/[0.03] text-slate-300 hover:border-slate-600"}`}>${q}</button>
            ))}
          </div>
          <div data-testid="bet-dialog-payout" className="rounded-xl bg-white/[0.04] px-4 py-2.5 space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-slate-400">Payout</span><span className="font-mono font-bold text-white">{money(payout)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Profit</span><span className="font-mono font-bold text-[#00D992]">+{money(Math.max(payout - dollars, 0))}</span></div>
            {bestTotal > 0 && dollars > 0 && (
              <div className="flex justify-between"><span className="text-slate-400">Fill</span>
                <span className="text-white">{dollars <= bestTotal + 0.01 ? "All at best price" : `${money(bestTotal)} at best · rest re-quoted`}</span></div>
            )}
          </div>
        </div>

        <div className="pt-1 border-t border-slate-800" />
        {linked ? (
          <button data-testid="bet-dialog-place" onClick={place} disabled={busy || !(dollars > 0)}
            className="flex w-full items-center justify-center gap-2 h-12 rounded-xl bg-[#00D992] font-semibold text-black hover:bg-[#00C483] hover:-translate-y-0.5 transition-[background-color,transform] disabled:opacity-60 disabled:hover:translate-y-0">
            {busy ? <><Loader2 className="h-5 w-5 animate-spin" /> Placing on Kalshi…</> : `Bet ${money(dollars)} to win ${money(Math.max(payout - dollars, 0))}`}
          </button>
        ) : (
          <button data-testid="bet-dialog-link" onClick={() => { onClose(); goTo("account"); }}
            className="w-full h-12 rounded-xl bg-white font-semibold text-slate-950 hover:bg-slate-200 transition-colors">Link Kalshi to place bet</button>
        )}
        <a data-testid="bet-dialog-open-kalshi" href={play.url} target="_blank" rel="noopener noreferrer"
          className="-mt-1 flex items-center justify-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors">Open on Kalshi instead <ExternalLink className="h-3 w-3" /></a>
        </>)}
      </DialogContent>
    </Dialog>
  );
};
