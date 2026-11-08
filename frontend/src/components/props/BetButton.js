import { ExternalLink, Loader2, Check } from "lucide-react";

// Bet = place on Kalshi with the linked key; the icon next to it opens the combo on Kalshi.
export const BetButton = ({ testid, url, busy, done, onBet, small }) => (
  <span className="inline-flex shrink-0 items-center gap-1">
    <button data-testid={testid} onClick={onBet} disabled={busy}
      className={`inline-flex items-center gap-1.5 rounded-lg ${small ? "px-2.5" : "px-3"} py-1.5 text-xs font-bold text-black transition-[background-color,transform] disabled:opacity-70 ${done ? "bg-white/70" : "bg-white hover:bg-slate-200 hover:-translate-y-px"}`}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : done && <Check className="h-3.5 w-3.5" />}{busy ? "Placing" : "Bet"}
    </button>
    <a data-testid={`${testid}-open`} href={url} target="_blank" rel="noopener noreferrer" title="Open on Kalshi"
      className="grid h-7 w-7 place-items-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white transition-colors"><ExternalLink className="h-3.5 w-3.5" /></a>
  </span>
);
