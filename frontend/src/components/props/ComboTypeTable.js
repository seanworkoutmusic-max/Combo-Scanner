import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";

const money = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tone = (v) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-white");
const COLS = [["type", "Combo", "left"], ["count", "Combos", "right"], ["record", "Record", "right"], ["hit", "Hit %", "right"],
  ["staked", "Staked", "right"], ["pnl", "P/L", "right"], ["roi", "ROI", "right"]];

// Settled stats per combo type, e.g. "6+ REB / 6+ AST".
export const groupByType = (bets) => {
  const m = new Map();
  bets.forEach((b) => {
    const g = m.get(b.type) || { type: b.type, count: 0, won: 0, lost: 0, partial: 0, open: 0, staked: 0, pnl: 0 };
    g.count += 1;
    if (b.status === "open") g.open += 1;
    else { g[b.status] += 1; g.staked += b.cost; g.pnl += b.pnl; }
    m.set(b.type, g);
  });
  return [...m.values()].map((g) => ({ ...g, record: g.won, hit: g.won + g.lost ? g.won / (g.won + g.lost) : 0, roi: g.staked ? g.pnl / g.staked : 0 }));
};

export const ComboTypeTable = ({ bets, selected, onSelect }) => {
  const [sort, setSort] = useState(["count", -1]);
  const rows = useMemo(() => groupByType(bets).sort((a, b) => {
    const [k, dir] = sort;
    return (typeof a[k] === "string" ? a[k].localeCompare(b[k], undefined, { numeric: true }) : a[k] - b[k] || a.hit - b.hit) * dir;
  }), [bets, sort]);
  const click = (k) => setSort(([c, d]) => [k, c === k ? -d : k === "type" ? 1 : -1]);
  return (
    <div data-testid="kp-types" className="rounded-xl border border-slate-800 bg-[#121212] overflow-x-auto">
      <div className="flex items-center justify-between px-4 pt-4">
        <span className="text-sm font-bold text-white">Performance by combo</span>
        {selected && <button data-testid="kp-type-clear" onClick={() => onSelect(null)} className="text-xs font-semibold text-slate-400 hover:text-white">Show all combos</button>}
      </div>
      <table className="w-full min-w-[720px] mt-2">
        <thead>
          <tr className="text-xs text-slate-400">
            {COLS.map(([k, l, al]) => (
              <th key={k} className={`py-3 px-4 font-semibold text-${al}`}>
                <button data-testid={`kp-type-sort-${k}`} onClick={() => click(k)} className={`inline-flex items-center gap-1 hover:text-white ${sort[0] === k ? "text-white" : ""}`}>
                  {l}{sort[0] === k && (sort[1] > 0 ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((g, i) => (
            <tr key={g.type} data-testid={`kp-type-row-${i}`} onClick={() => onSelect(selected === g.type ? null : g.type)}
              className={`border-t border-slate-800/70 cursor-pointer transition-colors ${selected === g.type ? "bg-white/[0.08] shadow-[inset_3px_0_0_#fff]" : "hover:bg-white/[0.03]"}`}>
              <td className="py-2.5 px-4 text-sm font-semibold text-white whitespace-nowrap">{g.type}</td>
              <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{g.count}{g.open ? <span className="text-sky-300"> · {g.open} open</span> : ""}</td>
              <td className="py-2.5 px-4 text-right font-mono text-sm text-white">{g.won}-{g.lost}{g.partial ? `-${g.partial}` : ""}</td>
              <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{(g.hit * 100).toFixed(1)}%</td>
              <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">${g.staked.toFixed(2)}</td>
              <td className={`py-2.5 px-4 text-right font-mono text-sm font-bold ${tone(g.pnl)}`}>{money(g.pnl)}</td>
              <td className={`py-2.5 px-4 text-right font-mono text-sm font-bold ${tone(g.roi)}`}>{g.roi > 0 ? "+" : g.roi < 0 ? "−" : ""}{Math.abs(g.roi * 100).toFixed(1)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
