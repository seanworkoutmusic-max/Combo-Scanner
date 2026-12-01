import { ArrowUpRight, Trash2 } from "lucide-react";
import { money } from "../../pages/BetTracker";

const POWER = { 2: 3, 3: 6, 4: 10, 5: 20, 6: 37.5 };
const FLEX_TOP = { 3: 3, 4: 6, 5: 10, 6: 25 };
export const slipMax = (s) => (s.kind === "flex" ? FLEX_TOP[s.n] : POWER[s.n]);
export const slipProfit = (s) => (s.status === "won" || s.status === "lost" ? (s.payout ?? 0) - s.stake : 0);
const LEG_TONE = { won: "text-emerald-400", lost: "text-red-400", push: "text-slate-400", void: "text-slate-500", pending: "text-slate-300" };

export const PPSlipRow = ({ s, onDelete }) => {
  const p = slipProfit(s);
  return (
    <tr data-testid={`ppslip-row-${s.id}`} className="border-t border-slate-800/70 hover:bg-white/[0.03] transition-colors align-top">
      <td className="py-3 px-4 text-xs font-mono text-slate-500 whitespace-nowrap">{new Date(s.created_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</td>
      <td className="py-3 px-4">
        <div className="flex items-start gap-3">
          <img src="/prizepicks.png" alt="" className="h-8 w-8 object-contain" />
          <div className="leading-tight">
            <div className="text-sm font-semibold text-white whitespace-nowrap">{s.n} Pick {s.kind === "flex" ? "Flex" : "Power"}</div>
            {s.legs.map((l) => (
              <div key={l.token} data-testid={`ppslip-leg-${s.id}-${l.token}`} className={`text-[11px] font-mono whitespace-nowrap ${LEG_TONE[l.status]}`}>
                {l.player} {l.side[0]}{l.line} {l.short}{l.actual != null ? ` · ${l.actual}` : ""}
              </div>
            ))}
          </div>
        </div>
      </td>
      <td className="py-3 px-4 text-sm font-semibold text-slate-300 whitespace-nowrap">
        <a data-testid={`ppslip-link-${s.id}`} href={s.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:text-white transition-colors">
          {((g) => `${g} game${g === 1 ? "" : "s"}`)(new Set(s.legs.map((l) => l.game)).size)} <ArrowUpRight className="h-3 w-3 text-slate-500" />
        </a>
      </td>
      <td className="py-3 px-4 text-right font-mono text-sm font-bold text-white">{slipMax(s)}x</td>
      <td className={`py-3 px-4 text-right font-mono text-sm font-bold ${s.ev > 0 ? "text-emerald-400" : "text-red-400"}`}>{`${s.ev > 0 ? "+" : ""}${(s.ev * 100).toFixed(1)}%`}</td>
      <td className="py-3 px-4 text-right font-mono text-sm text-slate-300">{money(s.stake)}</td>
      <td className="py-3 px-4 text-right font-mono text-sm text-slate-300">{money(s.stake * (slipMax(s) - 1))}</td>
      <td data-testid={`ppslip-profit-${s.id}`} className={`py-3 px-4 text-right font-mono text-sm font-bold ${s.status === "pending" ? "text-slate-500" : p > 0 ? "text-emerald-400" : p < 0 ? "text-red-400" : "text-slate-300"}`}>
        {s.status === "pending" ? "Pending" : money(p)}
        {s.status !== "pending" && <div className="text-[10px] font-mono font-normal text-slate-500">{s.status === "won" ? "Won" : s.status === "lost" ? "Lost" : "Void"} · ESPN</div>}
      </td>
      <td className="py-3 pl-2 pr-4">
        <button data-testid={`ppslip-delete-${s.id}`} onClick={() => onDelete(s)} title="Delete slip" className="text-slate-600 hover:text-red-400 transition-colors"><Trash2 className="h-4 w-4" /></button>
      </td>
    </tr>
  );
};
