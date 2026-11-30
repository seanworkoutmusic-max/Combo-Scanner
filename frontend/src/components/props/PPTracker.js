import { useEffect, useState } from "react";
import { toast } from "sonner";
import { getPrizePicksTracker, errMsg } from "../../lib/api";
import { PlayerPhoto } from "./PlayerPhoto";

const STAT_LABEL = { fieldGoalsAttempted: "FGA", threePointersAttempted: "3PA", twoPointersAttempted: "2PA", fieldGoalsMade: "FGM" };
const pct = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`);
const STATUS = { won: "text-emerald-400", lost: "text-red-400", push: "text-slate-300", void: "text-slate-500", pending: "text-sky-300" };
const record = (s) => `${s.won}-${s.lost}${s.push ? `-${s.push}` : ""}`;

const Card = ({ label, testid, children, sub }) => (
  <div data-testid={testid} className="rounded-xl border border-slate-800 bg-[#121212] px-5 py-4">
    <div className="text-xs text-slate-400">{label}</div>
    <div className="mt-1.5 font-mono text-2xl font-bold text-white">{children}</div>
    {sub && <div className="text-xs text-slate-500 mt-0.5">{sub}</div>}
  </div>
);

const Split = ({ title, rows, testid }) => (
  <div data-testid={testid} className="rounded-xl border border-slate-800 bg-[#121212] p-4">
    <div className="text-sm font-bold text-white mb-2">{title}</div>
    {rows.map(([k, s]) => (
      <div key={k} className="flex items-center justify-between py-1.5 text-sm border-t border-slate-800/70 first:border-0">
        <span className="font-semibold text-slate-300">{k}</span>
        <span className="flex items-center gap-4 font-mono">
          <span className="text-white">{record(s)}</span>
          <span className={`w-14 text-right ${s.hit_rate == null ? "text-slate-500" : s.hit_rate >= 0.5425 ? "text-emerald-400" : "text-red-400"}`}>{pct(s.hit_rate)}</span>
          <span className="w-16 text-right text-xs text-slate-500">{s.pending ? `${s.pending} open` : ""}</span>
        </span>
      </div>
    ))}
  </div>
);

// Every Optimizer play that hit a 10%+ edge, locked when first seen and graded after the game.
export const PPTracker = () => {
  const [d, setD] = useState(null);
  const [filter, setFilter] = useState("all");
  useEffect(() => { getPrizePicksTracker().then(setD).catch((e) => toast.error(errMsg(e))); }, []);
  if (!d) return <div data-testid="ppt-loading" className="py-20 text-center text-sm text-slate-500">Loading tracked plays…</div>;
  const s = d.summary;
  const picks = d.picks.filter((p) => filter === "all" || p.status === filter);
  return (
    <div data-testid="ppt" className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card label="Record" testid="ppt-record" sub={`W-L${s.push ? "-push" : ""} · ${s.void ? `${s.void} void · ` : ""}graded picks`}>{record(s)}</Card>
        <Card label="Hit rate" testid="ppt-hit-rate" sub="PrizePicks break-even 54.25%">
          <span className={s.hit_rate == null ? "" : s.hit_rate >= 0.5425 ? "text-emerald-400" : "text-red-400"}>{pct(s.hit_rate)}</span>
        </Card>
        <Card label="Pending" testid="ppt-pending" sub="graded after the game ends">{s.pending}</Card>
        <Card label="Avg edge when tracked" testid="ppt-avg-edge" sub={`every play at ${Math.round(d.min_edge * 100)}%+ edge`}>{s.avg_edge == null ? "—" : `+${(s.avg_edge * 100).toFixed(1)}%`}</Card>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Split title="By stat" testid="ppt-by-stat" rows={Object.entries(d.by_stat).map(([k, v]) => [STAT_LABEL[k], v])} />
        <Split title="By side" testid="ppt-by-side" rows={Object.entries(d.by_side)} />
      </div>
      <div className="rounded-xl border border-slate-800 bg-[#121212] overflow-x-auto">
        <div className="flex items-center justify-between px-4 pt-4">
          <span className="text-sm font-bold text-white">Tracked plays</span>
          <div className="flex items-center gap-5">
            {["all", "pending", "won", "lost", "push", "void"].map((f) => (
              <button key={f} data-testid={`ppt-filter-${f}`} onClick={() => setFilter(f)}
                className={`pb-1 border-b-2 text-sm font-semibold capitalize transition-colors ${filter === f ? "border-white text-white" : "border-transparent text-slate-500 hover:text-slate-300"}`}>{f}</button>
            ))}
          </div>
        </div>
        <table data-testid="ppt-table" className="w-full min-w-[820px] mt-2">
          <thead>
            <tr className="text-xs text-slate-400">
              {["Game", "Player", "Pick", "Proj", "Chance", "Edge", "Actual", "Result"].map((h, i) => (
                <th key={h} className={`py-3 px-3 font-semibold ${i < 3 ? "text-left" : "text-right"}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {picks.map((p) => (
              <tr key={p.key} data-testid={`ppt-row-${p.key.replace(/[^a-zA-Z0-9]/g, "-")}`} className="border-t border-slate-800/70 whitespace-nowrap hover:bg-white/[0.03] transition-colors">
                <td className="py-2.5 px-3 text-xs text-slate-500">{new Date(p.starts_at).toLocaleDateString([], { month: "short", day: "numeric" })} · {p.game}</td>
                <td className="py-2.5 px-3"><span className="flex items-center gap-2.5"><PlayerPhoto src={p.headshot} name={p.player} size={26} /><span className="text-sm font-semibold text-white">{p.player}</span></span></td>
                <td className="py-2.5 px-3 text-sm text-slate-200">{p.side} {p.line} <span className="text-slate-500">{STAT_LABEL[p.stat]}</span></td>
                <td className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{p.proj ?? "—"}</td>
                <td className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{pct(p.p)}</td>
                <td className="py-2.5 px-3 text-right font-mono text-sm text-emerald-400">+{(p.edge * 100).toFixed(1)}%</td>
                <td className="py-2.5 px-3 text-right font-mono text-sm font-bold text-white">{p.actual ?? "—"}</td>
                <td className={`py-2.5 px-3 text-right text-xs font-semibold uppercase tracking-wider ${STATUS[p.status]}`}>{p.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!picks.length && <div data-testid="ppt-empty" className="py-12 text-center text-sm text-slate-500">No plays here yet.</div>}
      </div>
    </div>
  );
};
