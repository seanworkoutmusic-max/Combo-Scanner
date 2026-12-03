import { Fragment, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Loader2, RefreshCw, Trophy } from "lucide-react";
import { getFantasyGames, getFantasyBoard, errMsg } from "../lib/api";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../components/ui/select";

const ESPN = { WAS: "wsh" };
const Logo = ({ team, size = 18 }) => (
  <img src={`https://a.espncdn.com/i/teamlogos/nfl/500/${(ESPN[team] || team || "").toLowerCase()}.png`} alt="" width={size} height={size}
    className="inline-block object-contain" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} />
);
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }) : "");
const pct = (x) => (x == null ? "–" : `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);
const num = (x) => (x == null ? "–" : `${x > 0 ? "+" : ""}${x.toFixed(1)}`);

const Pick = ({ value, onChange, items, testid }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger data-testid={testid} className="h-10 w-auto min-w-[8.5rem] gap-2 border-slate-700 bg-[#0E0E0E] text-white font-semibold"><SelectValue /></SelectTrigger>
    <SelectContent className="bg-[#0E0E0E] border-slate-700 text-white">
      {items.map(([k, l]) => <SelectItem key={k} value={k} data-testid={`${testid}-${k}`}>{l}</SelectItem>)}
    </SelectContent>
  </Select>
);

const GameChip = ({ g, on, toggle }) => (
  <button data-testid={`fantasy-game-${g.id}`} onClick={toggle}
    className={`shrink-0 text-left rounded-xl border px-4 py-3 transition-colors ${on ? "border-white bg-white/[0.06]" : "border-slate-800 bg-[#181818] opacity-60 hover:opacity-100"}`}>
    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{when(g.start)}</div>
    <div className="mt-1.5 text-sm inline-flex items-center gap-1.5 font-bold text-white">
      <Logo team={g.away} />{g.away}<span className="text-slate-600 font-normal">@</span><Logo team={g.home} />{g.home}
    </div>
    <div className="mt-1 text-xs text-slate-500">{g.lines} PrizePicks lines</div>
  </button>
);

const Row = ({ r, i, open, onToggle }) => (
  <Fragment>
    <tr data-testid={`fantasy-row-${i}`} onClick={onToggle} className="border-t border-slate-800/80 hover:bg-white/[0.03] cursor-pointer transition-colors">
      <td className="py-3.5 px-5 whitespace-nowrap">
        <div className="flex items-center gap-2"><Logo team={r.team} size={22} />
          <div><div className="text-white font-semibold">{r.player}</div>
            <div className="text-xs text-slate-500">{r.position} · {r.team} vs {r.opp || (r.team === r.game.home ? r.game.away : r.game.home)} · {when(r.game.start)}</div></div>
        </div>
      </td>
      <td className="py-3.5 px-4 text-right font-mono text-white">{r.line}</td>
      <td className="py-3.5 px-4 text-right font-mono text-white font-semibold">{r.projection.toFixed(1)}</td>
      <td className={`py-3.5 px-4 text-right font-mono ${r.edge > 0 ? "text-emerald-400" : "text-red-400"}`}>{num(r.edge)}</td>
      <td data-testid={`fantasy-edge-${i}`} className={`py-3.5 px-4 text-right font-mono font-bold ${r.edge > 0 ? "text-emerald-400" : "text-red-400"}`}>{pct(r.edge_pct)}</td>
      <td className="py-3.5 px-4 text-center">
        <span className={`inline-block rounded-md px-2.5 py-1 text-xs font-bold ${r.pick === "More" ? "bg-emerald-500/15 text-emerald-300" : "bg-red-500/15 text-red-300"}`}>{r.pick}</span>
      </td>
      <td className="py-3.5 px-4 text-right font-mono text-slate-300">{(r.hit_pct * 100).toFixed(0)}%</td>
      <td className="py-3.5 px-4 text-right"><ChevronDown className={`inline h-4 w-4 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`} /></td>
    </tr>
    {open && (
      <tr className="bg-[#141414]"><td colSpan={8} className="px-5 py-3">
        <div className="flex flex-wrap gap-2">
          {r.breakdown.map((b) => (
            <span key={b.stat} className="rounded-lg border border-slate-800 px-3 py-1.5 text-xs text-slate-300">
              <span className="text-slate-500">{b.stat}</span> <span className="font-mono text-white">{b.mean.toFixed(1)}</span>
              <span className="text-slate-500"> → </span><span className="font-mono">{b.points.toFixed(1)} pts</span>
              <span className="text-slate-600"> · {b.books} book{b.books === 1 ? "" : "s"}</span>
            </span>
          ))}
          {r.missing.length > 0 && <span className="rounded-lg border border-amber-500/30 px-3 py-1.5 text-xs text-amber-300">No book line: {r.missing.join(", ")} (counted as 0)</span>}
        </div>
      </td></tr>
    )}
  </Fragment>
);

export default function FantasyScore() {
  const [meta, setMeta] = useState(null);
  const [sel, setSel] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [side, setSide] = useState("all");
  const [pos, setPos] = useState("all");
  const [minEdge, setMinEdge] = useState("0");
  const [open, setOpen] = useState(null);

  useEffect(() => {
    getFantasyGames().then((m) => { setMeta(m); setSel(new Set(m.games.map((g) => g.id))); }).catch((e) => toast.error(errMsg(e)));
  }, []);

  const games = meta?.games || [];
  const picked = games.filter((g) => sel?.has(g.id));
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const scan = async () => {
    if (!picked.length) return toast.error("Pick at least one game");
    setLoading(true);
    try {
      const d = await getFantasyBoard({ events: picked.map((g) => g.id).join(","), refresh: true });
      setData(d);
      if (d.error) toast.error(d.error);
    } catch (e) { toast.error(errMsg(e)); } finally { setLoading(false); }
  };

  const rows = useMemo(() => (data?.rows || []).filter((r) => (side === "all" || r.pick === side)
    && (pos === "all" || r.position === pos) && Math.abs(r.edge_pct || 0) * 100 >= +minEdge), [data, side, pos, minEdge]);
  const quota = data?.quota?.remaining ?? meta?.quota?.remaining;
  const ppErr = data?.prizepicks_error || meta?.prizepicks_error;

  return (
    <div data-testid="fantasy-page" className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-tight"><Trophy className="h-8 w-8 text-white" /> Fantasy Score</h1>
          <p className="text-sm text-slate-400 mt-1">NFL PrizePicks Fantasy Score lines vs a projection built from sportsbook receptions, yards and TD odds.</p>
        </div>
        <div className="flex items-center gap-3">
          {quota != null && <span data-testid="fantasy-credits" className="text-xs text-slate-500">{quota} Odds API credits left</span>}
          <button data-testid="fantasy-scan-btn" onClick={scan} disabled={loading || !picked.length}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            {data ? "Refresh" : "Scan"} {picked.length} game{picked.length === 1 ? "" : "s"}
            <span className="text-slate-500 font-normal">· up to {picked.length * (meta?.credits_per_game || 7)} credits</span>
          </button>
        </div>
      </div>

      {ppErr && <div data-testid="fantasy-pp-error" className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">{ppErr}. The server may be blocked by PrizePicks; try again in a minute.</div>}
      {meta && !meta.odds_api && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">ODDS_API_KEY is not set on the server.</div>}

      {!meta ? <div className="py-10 text-center text-sm text-slate-500">Loading games…</div>
        : !games.length ? <div data-testid="fantasy-no-games" className="py-10 text-center text-sm text-slate-500">No NFL games with PrizePicks Fantasy Score lines right now.</div>
        : <div className="flex gap-2 overflow-x-auto pb-1">{games.map((g) => <GameChip key={g.id} g={g} on={sel?.has(g.id)} toggle={() => toggle(g.id)} />)}</div>}

      <div className="flex items-center gap-3 flex-wrap">
        <Pick testid="fantasy-side" value={side} onChange={setSide} items={[["all", "More & Less"], ["More", "More only"], ["Less", "Less only"]]} />
        <Pick testid="fantasy-pos" value={pos} onChange={setPos} items={[["all", "All positions"], ["QB", "QB"], ["RB", "RB"], ["WR", "WR"], ["TE", "TE"]]} />
        <Pick testid="fantasy-min-edge" value={minEdge} onChange={setMinEdge} items={[["0", "Any edge"], ["5", "5%+ edge"], ["10", "10%+ edge"], ["15", "15%+ edge"], ["20", "20%+ edge"]]} />
        {data && <span data-testid="fantasy-count" className="text-sm text-slate-500">{rows.length} lines{data.unmatched?.length ? ` · ${data.unmatched.length} PrizePicks players without book props` : ""}</span>}
      </div>

      <div className="rounded-xl border border-slate-800 bg-[#181818] overflow-x-auto">
        {loading && !data ? <div className="py-16 flex items-center justify-center gap-2 text-sm text-slate-400"><Loader2 className="h-4 w-4 animate-spin" /> Pricing props…</div>
          : !data ? <div data-testid="fantasy-ready" className="py-16 text-center text-sm text-slate-500">Pick games and hit Scan. Sportsbook props cost Odds API credits and are cached for 20 minutes.</div>
          : !rows.length ? <div data-testid="fantasy-empty" className="py-16 text-center text-sm text-slate-500">No lines match these filters.</div> : (
          <table className="w-full text-sm">
            <thead><tr className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              <th className="py-3 px-5 text-left">Player</th><th className="py-3 px-4 text-right">PrizePicks</th><th className="py-3 px-4 text-right">Projection</th>
              <th className="py-3 px-4 text-right">Diff</th><th className="py-3 px-4 text-right text-white">Edge</th><th className="py-3 px-4 text-center">Pick</th>
              <th className="py-3 px-4 text-right" title="Rough chance the pick hits, assuming fantasy score spread of ~45% of the projection">Hit %</th><th className="py-3 px-4" />
            </tr></thead>
            <tbody>{rows.map((r, i) => {
              const k = `${r.player}${r.line}`;
              return <Row key={k} r={r} i={i} open={open === k} onToggle={() => setOpen(open === k ? null : k)} />;
            })}</tbody>
          </table>
        )}
      </div>
      <p className="text-xs text-slate-600">Scoring: 1 per reception, 0.1 per rush/rec yard, 0.04 per pass yard, 4 per pass TD, 6 per rush/rec TD, −1 per INT. Fumbles and 2-pt conversions aren't projected. Hit % is an estimate, not a price.</p>
    </div>
  );
}
