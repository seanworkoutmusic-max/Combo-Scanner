import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Check, Plus, RefreshCw } from "lucide-react";
import { PPSlip } from "../components/props/PPSlip";
import { PPTracker } from "../components/props/PPTracker";
import { getPrizePicksProps, errMsg } from "../lib/api";
import { PlayerPhoto } from "../components/props/PlayerPhoto";
import { TeamLogo } from "../components/props/TeamLogo";

const BREAK_EVEN = 0.5425; // PrizePicks 5/6-pick flex break-even per leg
const prob = (a) => { const n = Number(a); return !a || Number.isNaN(n) ? null : n > 0 ? 100 / (n + 100) : -n / (-n + 100); };
const pct = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`);
const tip = (s) => (s ? new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

// Best side (or the forced side): Fanatics when it has the same line (devigged if both sides), else the model.
export const edgeOf = (f, m, only) => {
  let sides, extra;
  if (f?.same_line) {
    sides = [["Over", f.fair_over ?? prob(f.over)], ["Under", f.fair_over != null ? 1 - f.fair_over : prob(f.under)]];
    extra = { oneWay: f.fair_over == null || f.one_way, fanatics: true };
  } else if (m) {
    sides = [["Over", m.over], ["Under", m.under]];
    extra = { model: true };
  } else return null;
  const best = sides.filter(([s, p]) => p != null && (!only || s === only)).sort((a, b) => b[1] - a[1])[0];
  return best ? { side: best[0], p: best[1], edge: best[1] - BREAK_EVEN, ...extra } : null;
};

export const tokenOf = (r, side) => {
  const link = side === "Under" ? r.pp_under_link || r.pp_link?.replace("-o-", "-u-") : r.pp_link;
  return link ? decodeURIComponent(link.split("projections=")[1] || "") : null;
};

export const STATS = [["fieldGoalsAttempted", "FGA", "field goals attempted"], ["threePointersAttempted", "3PA", "threes attempted"],
  ["twoPointersAttempted", "2PA", "twos attempted"], ["fieldGoalsMade", "FGM", "field goals made"]];
const f1 = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`);
// Hover text explaining how each projection was built.
const howTo = (m, stat) => {
  if (!m) return "";
  const base = `FG ${f1(m.fg_pct)} · 3PT ${f1(m.tp_pct)} · 2PT ${f1(m.two_pct)} · ${m.ftm_g} FTM/g · proj 3PM ${m.proj_3pm_used}`;
  return {
    fieldGoalsAttempted: `(proj pts − ${m.ftm_g} FTM) ÷ ${m.pps} pts/shot`,
    threePointersAttempted: `proj 3PM ${m.proj_3pm_used} ÷ 3PT ${f1(m.tp_pct)}`,
    fieldGoalsMade: `(proj pts − ${m.ftm_g} FTM − proj 3PM) ÷ 2`,
    twoPointersAttempted: `(proj FGM − proj 3PM) ÷ 2PT ${f1(m.two_pct)}`,
  }[stat] + `\n${base}`;
};

const Row = ({ r, picked, onToggle, stat }) => {
  const e = r.edge;
  const slug = r.id.replace(/[^a-zA-Z0-9]/g, "-");
  return (
    <tr data-testid={`fga-row-${slug}`} className={`group whitespace-nowrap border-t border-slate-800/70 transition-colors ${picked ? "bg-[#1a2440] shadow-[inset_3px_0_0_#7c9cff]" : "hover:bg-white/[0.03]"}`}>
      <td className="py-2.5 px-4">
        <div className="flex items-center gap-3">
          <PlayerPhoto src={r.headshot} name={r.player} size={32} />
          <div className="text-sm whitespace-nowrap">
            <div className="font-semibold text-white">{r.player}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500"><TeamLogo team={r.team} size={13} />{r.team} · {r.game} · {tip(r.starts_at)}</div>
          </div>
        </div>
      </td>
      <td data-testid={`fga-pp-line-${slug}`} className="py-2.5 px-3 text-right font-mono text-sm font-bold text-white">{r.line}</td>
      <td data-testid={`fga-proj-pts-${slug}`} title={r.proj_books ? `No-vig points line averaged over ${r.proj_books} books` : ""} className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{r.proj_pts ?? "—"}</td>
      <td data-testid={`fga-proj-3pm-${slug}`} title={r.proj_3pm_books ? `No-vig threes line averaged over ${r.proj_3pm_books} books` : "No sportsbook threes line, season average used"} className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{r.proj_3pm ?? "—"}</td>
      <td data-testid={`fga-ftm-${slug}`} title={r.model ? `${r.model.fta_g} FTA/g × ${f1(r.model.ft_pct)} FT%` : ""} className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{r.model?.ftm_g ?? "—"}</td>
      <td data-testid={`fga-proj-stat-${slug}`} className="py-2.5 px-3 text-right font-mono text-sm font-semibold text-white" title={howTo(r.model, stat)}>
        {r.model?.proj ?? "—"}
      </td>
      <td className="py-2.5 px-3 text-right font-mono text-sm text-slate-300">{e ? `${e.side} ${pct(e.p)}${e.oneWay ? "*" : ""}` : "—"}</td>
      <td data-testid={`fga-edge-${slug}`} className={`py-2.5 px-4 text-right font-mono text-sm font-bold ${e == null ? "text-slate-600" : e.edge > 0 ? "text-emerald-400" : "text-red-400"}`}>
        {e == null ? "—" : `${e.edge > 0 ? "+" : ""}${(e.edge * 100).toFixed(1)}%`}
      </td>
      <td className="py-2.5 px-3 text-right whitespace-nowrap">
        <span className="inline-flex items-center gap-2">
        {e && tokenOf(r, e.side) && (
          <button data-testid={`fga-add-${slug}`} onClick={() => onToggle(r)} title={picked ? "Remove from slip" : `Add ${e.side} ${r.line} to slip`}
            className={`h-6 w-6 inline-flex items-center justify-center rounded-full border transition-[opacity,background-color] ${picked ? "opacity-100 border-[#7c9cff] bg-[#7c9cff] text-slate-950" : "opacity-0 group-hover:opacity-100 focus:opacity-100 border-slate-400 text-white hover:bg-white/10"}`}>
            {picked ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        )}
        </span>
      </td>
    </tr>
  );
};

export default function PrizePicksFga() {
  const [byStat, setByStat] = useState({});
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState(() => localStorage.getItem("pp-side") || "");
  useEffect(() => localStorage.setItem("pp-side", only), [only]);
  const [stat, setStat] = useState(() => localStorage.getItem("pp-stat") || STATS[0][0]);
  const [, short, label] = STATS.find(([k]) => k === stat) || STATS[0];
  const data = byStat[stat] || null;
  // Loads every stat at once so each tab can show its line count.
  const load = async () => {
    setLoading(true);
    await Promise.all(STATS.map(([k]) => getPrizePicksProps(k).then((d) => setByStat((m) => ({ ...m, [k]: d })))
      .catch((e) => k === stat && toast.error(errMsg(e)))));
    setLoading(false);
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => localStorage.setItem("pp-stat", stat), [stat]);

  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, edge: edgeOf(r.fanatics, r.model, only) }))
    .filter((r) => !q || `${r.player} ${r.team} ${r.game}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.edge?.edge ?? -9) - (a.edge?.edge ?? -9) || (a.starts_at || "").localeCompare(b.starts_at || "") || a.game.localeCompare(b.game) || b.line - a.line), [data, q, only]);
  const withFan = rows.filter((r) => r.fanatics).length;
  const [picks, setPicks] = useState(() => { try { return JSON.parse(localStorage.getItem("pp-slip") || "[]"); } catch { return []; } });
  useEffect(() => localStorage.setItem("pp-slip", JSON.stringify(picks)), [picks]);
  const toggle = (r) => setPicks((ps) => ps.some((p) => p.id === r.id) ? ps.filter((p) => p.id !== r.id)
    : [...ps.filter((p) => p.player !== r.player), { id: r.id, token: tokenOf(r, r.edge.side), player: r.player, label, side: r.edge.side, line: r.line, p: r.edge.p }]);
  const [view, setView] = useState("board");
  const live = picks.map((p) => { const r = rows.find((x) => x.id === p.id); return r?.edge && r.edge.side === p.side ? { ...p, p: r.edge.p, line: r.line } : p; });

  return (
    <div className="relative space-y-6">
      <div className="absolute right-0 top-1">
        <button data-testid="fga-view-tracker" onClick={() => setView(view === "tracker" ? "board" : "tracker")}
          className={`flex items-center gap-1.5 h-9 px-3.5 rounded-lg border text-sm font-semibold transition-colors ${view === "tracker" ? "border-white bg-white text-slate-950" : "border-slate-600 text-white hover:bg-white/[0.06]"}`}>
          <BarChart3 className="h-3.5 w-3.5" /> {view === "tracker" ? "Back to board" : "Model Performance"}
        </button>
      </div>
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 data-testid="fga-title" className="flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-tight">
            <img src="/prizepicks.png" alt="" data-testid="fga-title-logo" className="h-8 w-8 object-contain" /> Optimizer
          </h1>
          <div data-testid="fga-stat-tabs" className="flex items-center gap-6 mt-4">
            {STATS.map(([k, l]) => (
              <button key={k} data-testid={`fga-stat-${l.toLowerCase()}`} onClick={() => { setStat(k); setView("board"); }}
                className={`flex items-center gap-2 pb-2 border-b-2 text-sm font-semibold transition-colors ${view === "board" && k === stat ? "border-white text-white" : "border-transparent text-slate-500 hover:text-slate-300"}`}>
                {l}<span data-testid={`fga-stat-count-${l.toLowerCase()}`} className="font-mono text-xs font-normal text-slate-500">{byStat[k]?.rows?.length ?? ""}</span>
              </button>
            ))}
          </div>
          {view === "board" && <p data-testid="fga-updated" className="text-sm font-semibold text-white mt-1">
            {data ? `${rows.length} PrizePicks lines · ${withFan} with Fanatics odds · updated ${new Date(data.updated_at || Date.now()).toLocaleTimeString()}` : "Loading lines…"}
          </p>}
          {view === "tracker" && <p data-testid="fga-tracker-caption" className="text-sm font-semibold text-white mt-1">Model Performance: every play that hit a 10%+ edge, locked in the first time it showed, graded after the game.</p>}
        </div>
        <div className="flex items-center gap-2 flex-wrap justify-end">
        {view === "board" && <div className="flex items-center gap-2">
          <div data-testid="fga-side-toggle" className="flex h-9 p-0.5 rounded-lg border border-slate-700 bg-[#0E0E0E]">
            {[["", "All"], ["Over", "Overs"], ["Under", "Unders"]].map(([v, l]) => (
              <button key={l} data-testid={`fga-side-${l.toLowerCase()}`} onClick={() => setOnly(v)}
                className={`px-3 rounded-md text-sm font-semibold transition-colors ${only === v ? "bg-white text-slate-950" : "text-slate-400 hover:text-white"}`}>{l}</button>
            ))}
          </div>
          <input data-testid="fga-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or team"
            className="h-9 w-56 px-3 rounded-lg border border-slate-700 bg-[#0E0E0E] text-sm text-white outline-none focus:border-white/60 placeholder:text-slate-600" />
          <button data-testid="fga-refresh-btn" onClick={load} disabled={loading}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>}
        </div>
      </div>

      {view === "tracker" ? <PPTracker /> : (<>
      {data && !data.configured && <div data-testid="fga-not-configured" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">SportsGameOdds key is missing.</div>}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_340px] gap-5 items-start">
      <div className="space-y-3 min-w-0">
      <div className="rounded-xl border border-slate-800 bg-[#181818] overflow-x-auto">
        <table data-testid="fga-table" className="w-full min-w-[820px]">
          <thead>
            <tr className="text-xs text-slate-400">
              <th className="py-3 px-3 text-left font-semibold">Player</th>
              <th className="py-3 px-3 text-right font-semibold"><span className="inline-flex items-center gap-1.5"><img src="/prizepicks.png" alt="" data-testid="fga-pp-head-logo" className="h-4 w-4 object-contain" />PrizePicks</span></th>
              <th className="py-3 px-3 text-right font-semibold">Sportsbook Proj Pts</th>
              <th className="py-3 px-3 text-right font-semibold">Sportsbook Proj 3s</th>
              <th className="py-3 px-3 text-right font-semibold">FTM/G</th>
              <th className="py-3 px-3 text-right font-semibold">Proj {short}</th>
              <th className="py-3 px-3 text-right font-semibold">Fair</th>
              <th className="py-3 px-3 text-right font-semibold">Edge</th>
              <th className="py-3 px-3 text-right font-semibold" />
            </tr>
          </thead>
          <tbody>{rows.map((r) => <Row key={r.id} r={r} picked={picks.some((p) => p.id === r.id)} onToggle={toggle} stat={stat} />)}</tbody>
        </table>
        {data && !rows.length && <div data-testid="fga-empty" className="py-16 text-center text-sm text-slate-500">No PrizePicks {label} lines right now.</div>}
      </div>
      {data && rows.length > 0 && !withFan && (
        <p data-testid="fga-no-fanatics" className="text-xs text-slate-500">Fanatics hasn't posted {label} odds for these games yet. They usually appear closer to tip-off.</p>
      )}
      <p className="text-xs text-slate-600">* Fanatics only posts the Over on these lines, so an assumed 7% margin is removed. Fair uses Fanatics odds whenever Fanatics has the exact PrizePicks line (FGM via Bestbook), otherwise the model.</p>
      </div>
      <PPSlip picks={live} onRemove={(id) => setPicks((ps) => ps.filter((p) => p.id !== id))} onClear={() => setPicks([])} />
      </div>
      </>)}
    </div>
  );
}
