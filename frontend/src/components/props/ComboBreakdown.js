import { fmtAmerican, probToAmerican } from "../../lib/ev";
import { evPct, legOver } from "../../lib/slip";

const SHORT = { dk: "DK", fd: "FD", fan: "FAN", mgm: "MGM", hr: "HR" };
const pct = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`);
const odds = (p) => (p ? fmtAmerican(probToAmerican(p)) : "—");
const signed = (v) => (v == null ? "—" : `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}%`);
const tone = (v) => (v == null ? "text-slate-500" : v > 0 ? "text-emerald-400" : "text-red-400");

const Row = ({ label, value, testid, className = "text-white" }) => (
  <div className="flex items-center justify-between text-sm">
    <span className="text-slate-400">{label}</span>
    <span data-testid={testid} className={`font-mono font-semibold ${className}`}>{value}</span>
  </div>
);

// Leg-by-leg fair odds across books, plus how much the books' parlay price bakes in correlation.
export const ComboBreakdown = ({ legs, legInfo, sgpFair, kalshi, fees }) => {
  if (!legInfo?.length) return null;
  const fairs = legInfo.map((l) => l.fair);
  const indep = fairs.every((f) => f != null) ? fairs.reduce((a, b) => a * b, 1) : null;
  const corr = sgpFair != null && indep ? sgpFair / indep - 1 : null;
  const evIndep = evPct(indep, kalshi, fees);
  const evSgp = evPct(sgpFair, kalshi, fees);
  return (
    <div data-testid="combo-breakdown" className="rounded-xl border border-slate-800 bg-[#181818]">
      <div className="px-3 py-3 border-b border-slate-800 text-sm font-semibold">Full breakdown</div>
      <div className="px-3 divide-y divide-slate-800/60">
        {legs.map((l, i) => {
          const info = legInfo[i] || {};
          return (
            <div key={l.ticker} data-testid={`breakdown-leg-${i}`} className="py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-100 truncate">{l.ob_key != null ? `${legOver(l)} · ${l.market}` : `${legOver(l)} · ${l.player} ${l.market}`}</span>
                <span className="shrink-0 text-right">
                  <span className="font-mono text-sm font-semibold text-white">{pct(info.fair)}</span>
                  <span className="ml-1.5 font-mono text-xs text-slate-500">{odds(info.fair)}</span>
                </span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                <span>Kalshi <span className="text-sky-300">{l.yes_ask ? odds(l.yes_ask) : "—"}</span></span>
                {Object.entries(info.books || {}).map(([b, p]) => (
                  <span key={b} title={info.fair_by_book?.[b] != null ? `fair ${pct(info.fair_by_book[b])}` : "one side only, not used in fair"}>
                    {SHORT[b]} <span className="text-slate-300">{p.yes ?? "—"}</span>{p.no ? <span className="text-slate-600">/{p.no}</span> : null}
                  </span>
                ))}
                {!Object.keys(info.books || {}).length && <span>No straight odds at the books</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="px-3 py-3 border-t border-slate-800 space-y-1.5">
        <Row label="Legs multiplied (no correlation)" testid="breakdown-indep" value={`${pct(indep)} · ${odds(indep)}`} />
        <Row label="Books' parlay fair" testid="breakdown-sgp-fair" value={`${pct(sgpFair)} · ${odds(sgpFair)}`} />
        <Row label="Correlation boost" testid="breakdown-corr" value={signed(corr)} className={corr == null ? "text-slate-500" : "text-white"} />
        <Row label="Kalshi price" testid="breakdown-kalshi" value={kalshi ? `${pct(kalshi)} · ${odds(kalshi)}` : "—"} />
        <Row label="EV vs books' parlay" testid="breakdown-ev-sgp" value={signed(evSgp)} className={tone(evSgp)} />
        <Row label="EV vs legs multiplied" testid="breakdown-ev-indep" value={signed(evIndep)} className={tone(evIndep)} />
      </div>
    </div>
  );
};
