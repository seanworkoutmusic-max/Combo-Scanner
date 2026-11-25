import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, RefreshCw, Target } from "lucide-react";
import { getPrizePicksFga, errMsg } from "../lib/api";
import { PlayerPhoto } from "../components/props/PlayerPhoto";
import { TeamLogo } from "../components/props/TeamLogo";

const BREAK_EVEN = 0.5425; // PrizePicks 5/6-pick flex break-even per leg
const prob = (a) => { const n = Number(a); return !a || Number.isNaN(n) ? null : n > 0 ? 100 / (n + 100) : -n / (-n + 100); };
const pct = (p) => (p == null ? "—" : `${(p * 100).toFixed(1)}%`);
const tip = (s) => (s ? new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

// Best PrizePicks side from Fanatics: devigged when both sides exist, raw implied when one-way.
const edgeOf = (f, m) => {
  if (!f?.same_line) return m ? modelEdge(m) : null;
  const over = f.fair_over ?? prob(f.over);
  const under = f.fair_over != null ? 1 - f.fair_over : prob(f.under);
  const best = [["Over", over], ["Under", under]].filter(([, p]) => p != null).sort((a, b) => b[1] - a[1])[0];
  return best ? { side: best[0], p: best[1], edge: best[1] - BREAK_EVEN, oneWay: f.fair_over == null } : null;
};

// No usable Fanatics line: fall back to the FGA projection.
const modelEdge = (m) => {
  const [side, p] = m.over >= m.under ? ["Over", m.over] : ["Under", m.under];
  return { side, p, edge: p - BREAK_EVEN, model: true };
};

const Row = ({ r }) => {
  const f = r.fanatics, e = r.edge;
  const slug = r.id.replace(/[^a-zA-Z0-9]/g, "-");
  return (
    <tr data-testid={`fga-row-${slug}`} className="border-t border-slate-800/70 hover:bg-white/[0.03] transition-colors">
      <td className="py-2.5 px-4">
        <div className="flex items-center gap-3">
          <PlayerPhoto src={r.headshot} name={r.player} size={32} />
          <div className="text-sm whitespace-nowrap">
            <div className="font-semibold text-white">{r.player}</div>
            <div className="flex items-center gap-1.5 text-xs text-slate-500"><TeamLogo team={r.team} size={13} />{r.team} · {r.game} · {tip(r.starts_at)}</div>
          </div>
        </div>
      </td>
      <td data-testid={`fga-pp-line-${slug}`} className="py-2.5 px-4 text-right font-mono text-sm font-bold text-white">{r.line}</td>
      <td data-testid={`fga-proj-pts-${slug}`} title={r.proj_books ? `No-vig points line averaged over ${r.proj_books} books` : ""} className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{r.proj_pts ?? "—"}</td>
      <td data-testid={`fga-proj-fga-${slug}`} className="py-2.5 px-4 text-right font-mono text-sm font-semibold text-white"
        title={r.model ? `FG ${(r.model.fg_pct * 100).toFixed(1)}% · 3PT ${r.model.tp_pct != null ? (r.model.tp_pct * 100).toFixed(1) + "%" : "—"} · ${r.model.pps} pts/shot · ${(r.model.ft_share * 100).toFixed(0)}% of pts from FTs · season ${r.model.season_fga} FGA` : ""}>
        {r.model?.fga ?? "—"}
        {r.model && <div className="text-[10px] font-normal text-slate-500">{r.model.pps} pts/shot</div>}
      </td>
      <td data-testid={`fga-fan-line-${slug}`} className={`py-2.5 px-4 text-right font-mono text-sm ${f && !f.same_line ? "text-amber-300" : "text-slate-300"}`}>{f?.line ?? "—"}</td>
      <td data-testid={`fga-fan-over-${slug}`} className="py-2.5 px-4 text-right font-mono text-sm text-slate-200">{f?.over ?? "—"}</td>
      <td data-testid={`fga-fan-under-${slug}`} className="py-2.5 px-4 text-right font-mono text-sm text-slate-200">{f?.under ?? "—"}</td>
      <td className="py-2.5 px-4 text-right font-mono text-sm text-slate-300">{e ? `${e.side} ${pct(e.p)}${e.oneWay ? "*" : ""}` : "—"}
        {e?.model && <div data-testid={`fga-model-tag-${slug}`} className="text-[10px] uppercase tracking-wider text-sky-400">model</div>}</td>
      <td data-testid={`fga-edge-${slug}`} className={`py-2.5 px-4 text-right font-mono text-sm font-bold ${e == null ? "text-slate-600" : e.edge > 0 ? "text-emerald-400" : "text-red-400"}`}>
        {e == null ? "—" : `${e.edge > 0 ? "+" : ""}${(e.edge * 100).toFixed(1)}%`}
      </td>
      <td className="py-2.5 px-4 text-right">
        {r.pp_link && (
          <a data-testid={`fga-pp-link-${slug}`} href={r.pp_link} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md border border-slate-700 text-xs font-semibold text-white hover:bg-white/[0.06] transition-colors">
            PrizePicks <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </td>
    </tr>
  );
};

export default function PrizePicksFga() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [q, setQ] = useState("");
  const load = async () => {
    setLoading(true);
    try { setData(await getPrizePicksFga()); } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []);

  const rows = useMemo(() => (data?.rows || []).map((r) => ({ ...r, edge: edgeOf(r.fanatics, r.model) }))
    .filter((r) => !q || `${r.player} ${r.team} ${r.game}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (b.edge?.edge ?? -9) - (a.edge?.edge ?? -9) || (a.starts_at || "").localeCompare(b.starts_at || "") || a.game.localeCompare(b.game) || b.line - a.line), [data, q]);
  const withFan = rows.filter((r) => r.fanatics).length;

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 data-testid="fga-title" className="flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-tight">
            <Target className="h-8 w-8 text-white" /> FGA Props
          </h1>
          <p className="text-sm text-slate-400 mt-1">PrizePicks Field Goals Attempted lines vs Fanatics odds. With no Fanatics line, a model projects FGA from the books' average points line ÷ season points per shot (FG% & 3PT%, minus free-throw points). Edge = win chance on the best side − PrizePicks' 54.25% break-even.</p>
          <p data-testid="fga-updated" className="text-sm font-semibold text-white mt-1">
            {data ? `${rows.length} PrizePicks lines · ${withFan} with Fanatics odds · updated ${new Date(data.updated_at || Date.now()).toLocaleTimeString()}` : "Loading lines…"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input data-testid="fga-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search player or team"
            className="h-9 w-56 px-3 rounded-lg border border-slate-700 bg-[#0E0E0E] text-sm text-white outline-none focus:border-white/60 placeholder:text-slate-600" />
          <button data-testid="fga-refresh-btn" onClick={load} disabled={loading}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {data && !data.configured && <div data-testid="fga-not-configured" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">SportsGameOdds key is missing.</div>}

      <div className="rounded-xl border border-slate-800 bg-[#181818] overflow-x-auto">
        <table data-testid="fga-table" className="w-full min-w-[1120px]">
          <thead>
            <tr className="text-xs text-slate-400">
              <th className="py-3 px-4 text-left font-semibold">Player</th>
              <th className="py-3 px-4 text-right font-semibold"><span className="inline-flex items-center gap-1.5"><img src="/prizepicks.png" alt="" className="h-4 w-4 rounded-[3px]" onError={(e) => { e.currentTarget.style.display = "none"; }} />PrizePicks</span></th>
              <th className="py-3 px-4 text-right font-semibold">Proj PTS</th>
              <th className="py-3 px-4 text-right font-semibold">Proj FGA</th>
              <th className="py-3 px-4 text-right font-semibold">Fanatics line</th>
              <th className="py-3 px-4 text-right font-semibold">Over</th>
              <th className="py-3 px-4 text-right font-semibold">Under</th>
              <th className="py-3 px-4 text-right font-semibold">Fair</th>
              <th className="py-3 px-4 text-right font-semibold">Edge</th>
              <th className="py-3 px-4 text-right font-semibold" />
            </tr>
          </thead>
          <tbody>{rows.map((r) => <Row key={r.id} r={r} />)}</tbody>
        </table>
        {data && !rows.length && <div data-testid="fga-empty" className="py-16 text-center text-sm text-slate-500">No PrizePicks Field Goals Attempted lines right now.</div>}
      </div>
      {data && rows.length > 0 && !withFan && (
        <p data-testid="fga-no-fanatics" className="text-xs text-slate-500">Fanatics hasn't posted Field Goals Attempted odds for these games yet. They usually appear closer to tip-off.</p>
      )}
      <p className="text-xs text-slate-600">* Fanatics only posted one side, so the % still includes their margin. Amber Fanatics line = different line than PrizePicks (no edge shown).</p>
    </div>
  );
}
