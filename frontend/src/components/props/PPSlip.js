import { ArrowUpRight, X } from "lucide-react";

// PrizePicks payouts: Power pays only if all hit; Flex pays by number of hits.
export const POWER = { 2: 3, 3: 6, 4: 10, 5: 20, 6: 37.5 };
export const FLEX = { 3: { 3: 3, 2: 1 }, 4: { 4: 6, 3: 1.5 }, 5: { 5: 10, 4: 2, 3: 0.4 }, 6: { 6: 25, 5: 2, 4: 0.4 } };

// P(exactly k hits) for independent legs.
export const hitDist = (ps) => ps.reduce((d, p) => d.map((v, k) => v * (1 - p) + (k ? d[k - 1] * p : 0)).concat(d[d.length - 1] * p), [1]);
export const ev = (table, ps) => hitDist(ps).reduce((s, v, k) => s + v * (table[k] || 0), 0) - 1;
// Per-leg chance that breaks even if every leg had it.
export const needs = (table, n) => {
  let lo = 0, hi = 1;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; ev(table, Array(n).fill(m)) > 0 ? (hi = m) : (lo = m); }
  return hi;
};
const pct = (p) => `${(p * 100).toFixed(1)}%`;
const signed = (p) => `${p > 0 ? "+" : ""}${(p * 100).toFixed(1)}%`;

const Mode = ({ label, table, ps }) => {
  if (!table) return null;
  const e = ev(table, ps);
  return (
    <div data-testid={`pp-slip-${label.toLowerCase()}`} className="flex items-center justify-between text-sm">
      <span className="font-semibold text-white">{label}</span>
      <span className="flex items-center gap-4 font-mono">
        <span className="text-xs text-slate-500">needs <span className="text-sm text-white">{pct(needs(table, ps.length))}</span></span>
        <span className={`w-16 text-right ${e > 0 ? "text-emerald-400" : "text-red-400"}`}>{signed(e)}</span>
      </span>
    </div>
  );
};

export const PPSlip = ({ picks, onRemove, onClear }) => {
  const ps = picks.map((p) => p.p);
  const n = picks.length;
  const link = `https://app.prizepicks.com/?projections=${picks.map((p) => p.token).join(",")}`;
  return (
    <aside data-testid="pp-slip" className="rounded-xl border border-slate-800 bg-[#181818] p-4 space-y-3 xl:sticky xl:top-6">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-bold text-white"><img src="/prizepicks.png" alt="" className="h-4 w-4 object-contain" />PrizePicks</span>
        <span className="flex items-center gap-3">
          <span data-testid="pp-slip-count" className="text-xs text-slate-500">{n} pick{n === 1 ? "" : "s"}</span>
          {n > 0 && <button data-testid="pp-slip-clear" onClick={onClear} className="h-7 px-2.5 rounded-md border border-slate-700 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors">Clear</button>}
        </span>
      </div>
      {!n ? <p data-testid="pp-slip-empty" className="py-6 text-center text-xs text-slate-500">Hover a play and tap + to add it.</p> : (<>
        <div className="divide-y divide-slate-800 border-y border-slate-800">
          {picks.map((p) => (
            <div key={p.id} data-testid={`pp-slip-pick-${p.token}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white truncate">{p.player} {p.label || "field goals attempted"}</div>
                <div className="text-xs text-slate-500">{p.side} {p.line}</div>
              </div>
              <span className="flex items-center gap-2 shrink-0">
                <span className="font-mono text-sm text-white">{pct(p.p)}</span>
                <button data-testid={`pp-slip-remove-${p.token}`} onClick={() => onRemove(p.id)} className="text-slate-500 hover:text-white"><X className="h-3.5 w-3.5" /></button>
              </span>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm"><span className="font-semibold text-white">Your legs</span><span data-testid="pp-slip-avg" className="font-mono text-white">{pct(ps.reduce((a, b) => a + b, 0) / n)}</span></div>
          <Mode label="Power" table={POWER[n] && { [n]: POWER[n] }} ps={ps} />
          <Mode label="Flex" table={FLEX[n]} ps={ps} />
          {n < 2 && <p className="text-xs text-slate-500">Add at least 2 picks for Power, 3 for Flex.</p>}
          {n > 6 && <p className="text-xs text-amber-300">PrizePicks allows up to 6 picks.</p>}
        </div>
        <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-sm">
          <span className="text-slate-400">All hit</span><span data-testid="pp-slip-allhit" className="font-mono text-white">{pct(ps.reduce((a, b) => a * b, 1))}</span>
        </div>
        <a data-testid="pp-slip-open" href={link} target="_blank" rel="noreferrer"
          className="flex items-center justify-center gap-2 h-10 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 transition-colors">
          <img src="/prizepicks.png" alt="" className="h-4 w-4 object-contain" /> Open in PrizePicks <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      </>)}
    </aside>
  );
};
