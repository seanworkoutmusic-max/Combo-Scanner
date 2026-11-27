import { useEffect, useMemo, useState } from "react";
import { Search, RefreshCw, ChevronDown } from "lucide-react";
import { getFantasyRankings, errMsg } from "../lib/api";
import { PlayerPhoto } from "../components/props/PlayerPhoto";

// Yahoo default scoring. Receptions: 1 = full PPR (default), 0.5 = half, 0 = standard.
const SCORING = [["ppr", "PPR", 1], ["half", "Half PPR", 0.5], ["std", "Standard", 0]];
const K_BONUS = 1.12;  // kicking-points props count every FG as 3; Yahoo pays 4-5 on 40+ yarders

export const fantasyPoints = (s, pos, rec) => (pos === "K" ? (s.kp || 0) * K_BONUS
  : (s.pass_yds || 0) * 0.04 + (s.pass_td || 0) * 4 - (s.int || 0) + (s.rush_yds || 0) * 0.1 + (s.rec_yds || 0) * 0.1 + (s.td || 0) * 6 + (s.rec || 0) * rec);

const POS = ["QB", "RB", "WR", "TE", "FLEX", "K"];
const COLS = {
  QB: [["PASSING", [["pass_yds", "Pass Yds", 1], ["pass_td", "Pass TDs", 1], ["int", "INTs", 1]]], ["RUSHING", [["rush_yds", "Rush Yds", 1]]], [null, [["td", "TDs", 2]]]],
  RB: [["RUSHING", [["rush_yds", "Rush Yds", 1]]], ["RECEIVING", [["rec", "Rec", 1], ["rec_yds", "Rec Yds", 1]]], [null, [["td", "TDs", 2]]]],
  WR: [["RECEIVING", [["rec", "Rec", 1], ["rec_yds", "Rec Yds", 1]]], ["RUSHING", [["rush_yds", "Rush Yds", 1]]], [null, [["td", "TDs", 2]]]],
  K: [["KICKING", [["kp", "Kicking Pts", 1]]]],
};
COLS.TE = COLS.WR;
COLS.FLEX = COLS.RB;

// New tier whenever the drop to the next player is clearly bigger than the usual gap.
const tiers = (rows) => {
  let t = 1;
  return rows.map((r, i) => {
    if (i > 0) {
      const gap = rows[i - 1].pts - r.pts;
      if (gap >= Math.max(0.6, rows[0].pts * 0.035)) t += 1;
    }
    return t;
  });
};

const fmt = (v, d) => (v == null ? "—" : v.toFixed(d));
const updatedLabel = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.toLocaleDateString("en-US", { weekday: "long" })} ${d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`;
};

const ScoringSelect = ({ value, onChange }) => (
  <div className="relative">
    <select data-testid="fantasy-scoring" value={value} onChange={(e) => onChange(e.target.value)}
      className="appearance-none h-10 pl-3.5 pr-9 rounded-lg border border-[#3b342e] bg-transparent text-sm text-white focus:outline-none focus:border-[#6b5f55]">
      {SCORING.map(([k, l]) => <option key={k} value={k} className="bg-[#1c1815]">{l}</option>)}
    </select>
    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9c928a]" />
  </div>
);

export default function FantasyRankings() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pos, setPos] = useState("QB");
  const [q, setQ] = useState("");
  const [scoring, setScoring] = useState("ppr");

  const load = () => {
    setLoading(true);
    getFantasyRankings().then((d) => { setData(d); setErr(null); }).catch((e) => setErr(errMsg(e))).finally(() => setLoading(false));
  };
  useEffect(load, []);

  const rec = SCORING.find(([k]) => k === scoring)[2];
  const rows = useMemo(() => {
    const all = (data?.players || [])
      .filter((p) => (pos === "FLEX" ? ["RB", "WR", "TE"].includes(p.pos) : p.pos === pos))
      .map((p) => ({ ...p, pts: fantasyPoints(p.stats, p.pos, rec) }))
      .sort((a, b) => b.pts - a.pts)
      .map((p, i) => ({ ...p, rank: i + 1 }));
    const t = tiers(all);
    const withTier = all.map((p, i) => ({ ...p, tier: t[i], newTier: i === 0 || t[i] !== t[i - 1] }));
    const needle = q.trim().toLowerCase();
    return needle ? withTier.filter((p) => p.name.toLowerCase().includes(needle)) : withTier;
  }, [data, pos, rec, q]);

  const groups = COLS[pos];
  const flatCols = groups.flatMap(([, cs]) => cs);

  return (
    <div data-testid="fantasy-page" className="fantasy-theme -mx-4 sm:-mx-6 2xl:-mx-10 -my-6 lg:-my-8 min-h-screen bg-[#1a1613] px-4 sm:px-6 2xl:px-10 py-8 text-white">
      <div className="max-w-[880px] space-y-5">
        <div className="space-y-1">
          <h1 data-testid="fantasy-title" className="text-[28px] font-bold tracking-tight">
            {data?.week ? `Week ${data.week} ` : ""}Fantasy Football Rankings
          </h1>
          <p className="text-[15px] text-[#a69c93]">Projections built from live sportsbook player props · Yahoo default scoring</p>
          {data?.updated_at && (
            <p data-testid="fantasy-updated" className="text-sm font-semibold text-[#f97316]">Updated: {updatedLabel(data.updated_at)}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div data-testid="fantasy-pos-tabs" className="flex items-center text-[15px]">
            {POS.map((p, i) => (
              <span key={p} className="flex items-center">
                {i > 0 && <span className="mx-3 h-4 w-px bg-[#3b342e]" />}
                <button data-testid={`fantasy-pos-${p.toLowerCase()}`} onClick={() => setPos(p)}
                  className={`transition-colors ${pos === p ? "font-bold text-white" : "text-[#9c928a] hover:text-white"}`}>{p}</button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#9c928a]" />
              <input data-testid="fantasy-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search players"
                className="h-10 w-44 sm:w-52 pl-10 pr-3 rounded-lg border border-[#3b342e] bg-transparent text-sm text-white placeholder:text-[#8a8079] focus:outline-none focus:border-[#6b5f55]" />
            </div>
            <ScoringSelect value={scoring} onChange={setScoring} />
          </div>
        </div>

        <div className="flex items-center justify-between text-sm">
          <span className="text-[#a69c93]">
            {data?.books?.length ? `Lines from ${data.books.join(", ")}` : ""}
          </span>
          <button data-testid="fantasy-refresh" onClick={load} disabled={loading}
            className="flex items-center gap-1.5 text-[#a69c93] hover:text-white disabled:opacity-50 transition-colors">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <div className="rounded-xl border border-[#3b342e] bg-[#1c1815] overflow-x-auto">
          {err ? <div data-testid="fantasy-error" className="py-16 text-center text-sm text-[#a69c93]">{err}</div>
            : !data ? <div className="py-16 text-center text-sm text-[#a69c93]">Loading sportsbook projections…</div>
            : !data.configured ? <div className="py-16 text-center text-sm text-[#a69c93]">The odds feed key isn't set up, so there are no lines to project from.</div>
            : !rows.length ? <div data-testid="fantasy-empty" className="py-16 text-center text-sm text-[#a69c93]">{q ? "No players match that search." : `No ${pos} lines posted yet. Books usually post player props a few days before kickoff.`}</div>
            : (
            <table data-testid="fantasy-table" className="w-full min-w-[640px] text-[15px]">
              <thead>
                <tr className="text-[11px] tracking-[0.14em] text-[#9c928a]">
                  <th colSpan={pos === "FLEX" ? 4 : 3} className="border-b border-[#3b342e]" />
                  {groups.map(([g, cs], i) => (
                    <th key={i} colSpan={cs.length} className="py-2.5 font-semibold border-b border-l border-[#3b342e]">{g || ""}</th>
                  ))}
                </tr>
                <tr className="text-[13px] text-[#d6cfc9]">
                  <th className="py-3 pl-4 pr-2 text-left font-semibold w-14">#</th>
                  <th className="py-3 px-2 text-left font-semibold">Player</th>
                  {pos === "FLEX" && <th className="py-3 px-2 text-left font-semibold">Pos</th>}
                  <th className="py-3 px-4 text-right font-semibold bg-[#26201c] border-l border-[#3b342e] underline underline-offset-4">Pts</th>
                  {flatCols.map(([k, l], i) => {
                    const firstInGroup = groups.some(([, cs]) => cs[0][0] === k);
                    return <th key={k} className={`py-3 px-4 text-right font-semibold whitespace-nowrap ${firstInGroup ? "border-l border-[#3b342e]" : ""}`}>{l}</th>;
                  })}
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.key} data-testid={`fantasy-row-${p.key.replace(/\s/g, "-")}`}
                    className={`relative ${p.newTier && !q ? "border-t-2 border-t-white" : "border-t border-[#2e2823]"}`}>
                    <td className="relative py-4 pl-4 pr-2 font-semibold">
                      {p.newTier && !q && (
                        <span data-testid={`fantasy-tier-${p.tier}`} className="absolute -top-[9px] left-0 rounded-sm bg-white px-1.5 text-[10px] font-bold leading-[16px] tracking-wider text-black">TIER {p.tier}</span>
                      )}
                      {p.rank}
                    </td>
                    <td className="py-3 px-2">
                      <div className="flex items-center gap-3">
                        <PlayerPhoto src={p.headshot} name={p.name} size={36} />
                        <div className="leading-tight">
                          <div className="font-semibold whitespace-nowrap">{p.name}</div>
                          <div className="text-[13px] text-[#a69c93] whitespace-nowrap">
                            {p.team ? `${p.team} ${p.home ? "vs" : "@"} ${p.opp}` : p.pos}
                          </div>
                        </div>
                      </div>
                    </td>
                    {pos === "FLEX" && <td className="py-3 px-2 text-[13px] text-[#a69c93]">{p.pos}</td>}
                    <td data-testid={`fantasy-pts-${p.key.replace(/\s/g, "-")}`} className="py-3 px-4 text-right bg-[#26201c] border-l border-[#3b342e] text-[#d6cfc9]">{p.pts.toFixed(1)}</td>
                    {flatCols.map(([k, , d]) => {
                      const firstInGroup = groups.some(([, cs]) => cs[0][0] === k);
                      return <td key={k} className={`py-3 px-4 text-right font-semibold ${firstInGroup ? "border-l border-[#3b342e]" : ""}`}>{fmt(p.stats[k], d)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="text-xs text-[#8a8079] leading-relaxed">
          Each stat is the average of every book's main line, adjusted by which side the book favors (vig removed). TDs are rushing + receiving from anytime-TD odds.
          Kickers use kicking-points props plus an average bonus for 40+ yard field goals. Fumbles aren't projected.
        </p>
      </div>
    </div>
  );
}
