import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getKalshiPortfolio, errMsg } from "../lib/api";
import { useApp } from "../lib/appContext";
import { ComboTypeTable, groupByType } from "../components/props/ComboTypeTable";

const money = (v, sign) => `${sign && v > 0 ? "+" : v < 0 ? "−" : ""}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tone = (v) => (v > 0 ? "text-emerald-400" : v < 0 ? "text-red-400" : "text-white");
const RANGES = [["7D", 7], ["30D", 30], ["All", 0]];

const Card = ({ label, children, testid, className = "" }) => (
  <div data-testid={testid} className={`rounded-xl border border-slate-800 bg-[#121212] px-5 py-4 ${className}`}>
    <div className="text-xs text-slate-400">{label}</div>
    <div className="mt-1.5 font-mono text-2xl font-bold">{children}</div>
  </div>
);

// Running profit from settled combos, from the range start (or first combo) through now.
const curve = (bets, days) => {
  const since = days ? Date.now() - days * 864e5 : 0;
  let run = 0;
  const pts = bets.filter((b) => b.pnl != null && new Date(b.time).getTime() >= since)
    .sort((a, b) => new Date(a.time) - new Date(b.time))
    .map((b) => ({ t: new Date(b.time).getTime(), pnl: +(run += b.pnl).toFixed(2) }));
  if (!pts.length) return [];
  return [{ t: since || pts[0].t - 1, pnl: 0 }, ...pts, { t: Date.now(), pnl: pts[pts.length - 1].pnl }];
};

const STATUS = { won: "text-emerald-400", lost: "text-red-400", partial: "text-amber-300", open: "text-sky-300" };

const HistoryRow = ({ b, i }) => (
  <tr data-testid={`kp-bet-${i}`} className="border-t border-slate-800/70 hover:bg-white/[0.03] transition-colors">
    <td className="py-2.5 px-4 text-xs text-slate-500 whitespace-nowrap font-mono">{b.time ? new Date(b.time).toLocaleDateString([], { month: "short", day: "numeric" }) : "—"}</td>
    <td className="py-2.5 px-4 text-sm text-white">{b.legs.length ? b.legs.join(" · ") : <span className="font-mono text-xs text-slate-500">{b.ticker}</span>}</td>
    <td className={`py-2.5 px-4 text-xs font-semibold uppercase tracking-wider ${STATUS[b.status]}`}>{b.status}</td>
    <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{money(b.cost)}</td>
    <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{b.payout == null ? "—" : money(b.payout)}</td>
    <td className={`py-2.5 px-4 text-right font-mono text-sm font-bold ${b.pnl == null ? "text-slate-500" : tone(b.pnl)}`}>{b.pnl == null ? "—" : money(b.pnl, true)}</td>
  </tr>
);

export default function KalshiPortfolio() {
  const { user, goTo } = useApp();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [range, setRange] = useState(7);
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(50);
  const linked = user?.kalshi_linked;
  const load = () => {
    setLoading(true);
    getKalshiPortfolio().then(setData).catch((e) => toast.error(errMsg(e))).finally(() => setLoading(false));
  };
  useEffect(() => { if (linked) load(); }, [linked]);

  const [ctype, setCtype] = useState(null);
  const typed = useMemo(() => (data?.bets || []).filter((b) => !ctype || b.type === ctype), [data, ctype]);
  const points = useMemo(() => curve(typed, range), [typed, range]);
  const rangePnl = points.length ? points[points.length - 1].pnl : 0; // eslint-disable-line
  const list = typed.filter((b) => filter === "all" || b.status === filter);
  const t = ctype ? groupByType(typed)[0] : null;
  const s = t ? { ...data.summary, won: t.won, lost: t.lost, partial: t.partial, open: t.open, trades: t.count, staked: +t.staked.toFixed(2), pnl: +t.pnl.toFixed(2), roi: t.roi } : data?.summary;

  if (!linked) {
    return (
      <div data-testid="kp-locked" className="max-w-lg mx-auto mt-24 rounded-xl border border-slate-800 bg-[#121212] p-8 text-center space-y-4">
        <img src="/kalshi.png" alt="" className="h-10 w-10 mx-auto rounded-md" />
        <p className="text-sm text-slate-300">{user ? "Link your Kalshi API key to see your balance and combo record." : "Sign in and link your Kalshi API key to see your balance and combo record."}</p>
        <button data-testid="kp-go-account" onClick={() => goTo("account")} className="h-9 px-4 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 transition-colors">
          {user ? "Link Kalshi" : "Sign in"}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <h2 data-testid="kp-title" className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-tight text-white">
          <img src="/kalshi.png" alt="" className="h-6 w-6 rounded-md" /> Performance
        </h2>
        <button data-testid="kp-refresh-btn" onClick={load} disabled={loading}
          className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {!data ? <div data-testid="kp-loading" className="py-24 text-center text-sm text-slate-500">Loading your Kalshi account…</div> : (<>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card label="Balance" testid="kp-balance"><span className="text-white">{money(data.balance)}</span>
            <div className="text-xs font-normal text-slate-500 mt-0.5">+ {money(data.portfolio_value)} in positions</div></Card>
          <Card label="Combos profit / loss" testid="kp-pnl"><span className={tone(s.pnl)}>{money(s.pnl, true)}</span>
            <div className="text-xs font-normal text-slate-500 mt-0.5">on {money(s.staked)} staked</div></Card>
          <Card label="ROI" testid="kp-roi"><span className={tone(s.roi)}>{s.roi > 0 ? "+" : s.roi < 0 ? "−" : ""}{Math.abs(s.roi * 100).toFixed(1)}%</span></Card>
          <Card label="Record" testid="kp-record"><span className="text-white">{s.won}-{s.lost}{s.partial ? `-${s.partial}` : ""}</span>
            <div className="text-xs font-normal text-slate-500 mt-0.5">{s.trades} combos{s.open ? ` · ${s.open} open` : ""}{s.partial ? " · W-L-partial" : ""}</div></Card>
        </div>

        <ComboTypeTable bets={data.bets} selected={ctype} onSelect={(v) => { setCtype(v); setShown(50); }} />

        <div data-testid="kp-chart" className="rounded-xl border border-slate-800 bg-[#121212] p-5">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-xs text-slate-400">{range ? `${range}-day performance` : "All-time performance"}{ctype ? ` · ${ctype}` : ""}</div>
              <div data-testid="kp-range-pnl" className={`font-mono text-2xl font-bold ${tone(rangePnl)}`}>{money(rangePnl, true)}</div>
            </div>
            <div className="flex items-center gap-5">
              {RANGES.map(([l, d]) => (
                <button key={l} data-testid={`kp-range-${l.toLowerCase()}`} onClick={() => setRange(d)}
                  className={`pb-1 border-b-2 text-sm font-semibold transition-colors ${range === d ? "border-white text-white" : "border-transparent text-slate-500 hover:text-slate-300"}`}>{l}</button>
              ))}
            </div>
          </div>
          <div className="h-48 mt-3">
            {points.length < 2 ? <div className="h-full flex items-center justify-center text-sm text-slate-500">No settled combos in this range.</div> : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                  <defs><linearGradient id="kpFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" stopOpacity={0.25} /><stop offset="100%" stopColor="#34d399" stopOpacity={0} /></linearGradient>
                    <linearGradient id="kpLoss" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f87171" stopOpacity={0.2} /><stop offset="100%" stopColor="#f87171" stopOpacity={0} /></linearGradient></defs>
                  <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} hide />
                  <YAxis hide domain={["auto", "auto"]} />
                  <Tooltip contentStyle={{ background: "#141414", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }}
                    labelFormatter={(t) => new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                    formatter={(v) => [money(v, true), "Profit"]} />
                  <Area type="stepAfter" dataKey="pnl" stroke={rangePnl < 0 ? "#f87171" : "#34d399"} strokeWidth={2} fill={rangePnl < 0 ? "url(#kpLoss)" : "url(#kpFill)"} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#121212] overflow-x-auto">
          <div className="flex items-center justify-between px-4 pt-4">
            <span className="text-sm font-bold text-white">Combo history{ctype ? <span className="text-slate-400 font-semibold"> · {ctype}</span> : ""}</span>
            <div className="flex items-center gap-5">
              {["all", "won", "lost", "partial", "open"].map((f) => (
                <button key={f} data-testid={`kp-filter-${f}`} onClick={() => { setFilter(f); setShown(50); }}
                  className={`pb-1 border-b-2 text-sm font-semibold capitalize transition-colors ${filter === f ? "border-white text-white" : "border-transparent text-slate-500 hover:text-slate-300"}`}>{f}</button>
              ))}
            </div>
          </div>
          <table data-testid="kp-history" className="w-full min-w-[760px] mt-2">
            <thead>
              <tr className="text-xs text-slate-400">
                <th className="py-3 px-4 text-left font-semibold">Settled</th>
                <th className="py-3 px-4 text-left font-semibold">Combo</th>
                <th className="py-3 px-4 text-left font-semibold">Result</th>
                <th className="py-3 px-4 text-right font-semibold">Cost</th>
                <th className="py-3 px-4 text-right font-semibold">Payout</th>
                <th className="py-3 px-4 text-right font-semibold">P/L</th>
              </tr>
            </thead>
            <tbody>{list.slice(0, shown).map((b, i) => <HistoryRow key={`${b.ticker}-${i}`} b={b} i={i} />)}</tbody>
          </table>
          {!list.length && <div data-testid="kp-empty" className="py-12 text-center text-sm text-slate-500">No combos here.</div>}
          {list.length > shown && (
            <button data-testid="kp-show-more" onClick={() => setShown((n) => n + 100)} className="w-full py-3 border-t border-slate-800 text-sm font-semibold text-slate-300 hover:text-white hover:bg-white/[0.03] transition-colors">
              Show more ({list.length - shown} left)
            </button>
          )}
        </div>
        <p className="text-xs text-slate-600">Pulled from your Kalshi account: every combo settlement and open combo. Cost includes Kalshi fees. Refreshes at most once a minute.</p>
      </>)}
    </div>
  );
}
