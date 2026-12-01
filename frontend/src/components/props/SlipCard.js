import { ArrowUpRight, ChevronDown, Link } from "lucide-react";
import { PlayerPhoto } from "./PlayerPhoto";
import { payoutText, slipLink } from "../../lib/slips";

const signed = (p) => `${p > 0 ? "+" : ""}${(p * 100).toFixed(1)}%`;
const when = (s) => (s ? new Date(s).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }) : "");

const Leg = ({ l, i, n }) => (
  <div data-testid={`slip-${n}-leg-${i}`} className="grid grid-cols-[minmax(0,1fr)_56px_60px] sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_70px_70px] items-center gap-x-3 sm:gap-4 px-4 sm:px-5 py-3 border-t border-slate-800/70">
    <div className="hidden sm:flex items-center gap-3 min-w-0">
      <PlayerPhoto src={l.headshot} name={l.player} size={34} />
      <div className="min-w-0">
        <div className="text-[11px] text-slate-500"><span className="mr-2 rounded bg-[#7c3aed] px-1.5 py-0.5 text-[10px] font-bold text-white">NBA</span>{when(l.starts_at)}</div>
        <div className="truncate text-sm font-semibold text-white">{l.game}</div>
      </div>
    </div>
    <div className="min-w-0">
      <div className="text-sm font-semibold text-white">Player {l.short}<span className="sm:hidden ml-1.5 text-xs font-normal text-slate-500">{l.game}</span></div>
      <div className="truncate text-sm text-slate-400">{l.player} {l.side} {l.line}</div>
    </div>
    <div className="text-right font-mono text-sm text-slate-300">{(l.p * 100).toFixed(1)}%</div>
    <div className={`text-right font-mono text-sm font-bold ${l.edge > 0 ? "text-emerald-400" : "text-red-400"}`}>{signed(l.edge)}</div>
  </div>
);

export const SlipCard = ({ s, n, open, onToggle, onBet }) => (
  <div data-testid={`slip-card-${n}`} className="overflow-hidden rounded-xl border border-slate-800 bg-[#0d0d0d] transition-colors hover:border-slate-700">
    <div className="flex items-center gap-4 pr-5">
      <button data-testid={`slip-toggle-${n}`} onClick={onToggle} className="flex flex-1 items-center gap-4 pl-5 py-4 text-left">
        <ChevronDown className={`h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} />
        <img src="/prizepicks.png" alt="" className="h-8 w-8 object-contain" />
        <span className="flex-1 font-semibold text-white">{s.type.label}</span>
        <span data-testid={`slip-ev-${n}`} className={`font-mono text-sm font-bold ${s.ev > 0 ? "text-emerald-400" : "text-red-400"}`}>{signed(s.ev)} EV</span>
      </button>
      <a data-testid={`slip-quick-bet-${n}`} href={slipLink(s)} target="_blank" rel="noreferrer" onClick={(e) => onBet(e, s)}
        title="Bet on PrizePicks and track it ($20)"
        className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-slate-700 bg-[#121212] text-white hover:border-amber-300/70 hover:text-amber-200 hover:shadow-[0_0_14px_rgba(251,191,36,0.3)] transition-[border-color,color,box-shadow]">
        <Link className="h-4 w-4" />
      </a>
    </div>
    {open && (
      <div className="scan-fade-in">
        {s.legs.map((l, i) => <Leg key={l.id} l={l} i={i} n={n} />)}
        <div className="flex items-center justify-between gap-3 border-t border-slate-800/70 px-5 py-3">
          <span data-testid={`slip-payout-${n}`} className="text-xs text-slate-500 whitespace-pre">Payout {payoutText(s.type)}</span>
          <div className="flex items-center gap-2">
            <a data-testid={`slip-open-${n}`} href={slipLink(s)} target="_blank" rel="noreferrer" onClick={(e) => onBet(e, s)}
              title="Opens PrizePicks and tracks this slip in Bet Tracker"
              className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-white text-slate-950 text-xs font-semibold hover:bg-amber-200 transition-colors">
              Bet on PrizePicks <ArrowUpRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    )}
  </div>
);
