import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Sparkles } from "lucide-react";
import { addPPSlip, getPPSlips, getPrizePicksProps, errMsg } from "../lib/api";
import { useApp } from "../lib/appContext";
import { STATS } from "./PrizePicksFga";
import { buildSlips, candidates, slipLink } from "../lib/slips";
import { SlipFilters } from "../components/props/SlipFilters";
import { SlipCard } from "../components/props/SlipCard";

const SLIP_STAKE = 20;
const DEFAULTS = { minEdge: 10, side: "", type: "power-3", noRepeat: true };
const saved = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("slip-filters")) }; } catch { return DEFAULTS; } };

export default function SlipGenerator() {
  const [byStat, setByStat] = useState({});
  const [loading, setLoading] = useState(false);
  const [f, setF] = useState(saved);
  const [applied, setApplied] = useState(saved);
  const [open, setOpen] = useState(0);
  const { user, goTo } = useApp();
  const betting = useRef(false);
  const [betTokens, setBetTokens] = useState(new Set());
  useEffect(() => {
    if (!user) return;
    getPPSlips().then((xs) => setBetTokens(new Set(xs.flatMap((x) => x.legs.map((l) => l.token))))).catch(() => {});
  }, [user]);

  // Opening a slip in PrizePicks counts as betting it: track it and drop its picks from the generator.
  const onBet = async (e, s) => {
    if (betting.current) return;
    if (!user) { e.preventDefault(); toast("Sign in to track slips in Bet Tracker"); goTo("account"); return; }
    betting.current = true;
    try {
      await addPPSlip({ kind: s.type.kind, n: s.type.n, ev: s.ev, stake: SLIP_STAKE, link: slipLink(s),
        legs: s.legs.map((l) => ({ player: l.player, team: l.team, game: l.game, starts_at: l.starts_at, stat: l.id.split(":")[0], short: l.short,
          side: l.side, line: l.line, p: l.p, token: l.token, headshot: l.headshot })) });
      setBetTokens((t) => new Set([...t, ...s.legs.map((l) => l.token)]));
      setOpen(0);
      toast.success(`${s.type.label} tracked in Bet Tracker`);
    } catch (err) { toast.error(errMsg(err)); }
    finally { betting.current = false; }
  };

  const load = async () => {
    setLoading(true);
    await Promise.all(STATS.map(([k]) => getPrizePicksProps(k).then((d) => setByStat((m) => ({ ...m, [k]: d }))).catch((e) => toast.error(errMsg(e)))));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const generate = () => { setApplied(f); setOpen(0); localStorage.setItem("slip-filters", JSON.stringify(f)); };
  const legs = useMemo(() => candidates(byStat, applied).filter((l) => !betTokens.has(l.token)), [byStat, applied, betTokens]);
  const slips = useMemo(() => buildSlips(legs, applied), [legs, applied]);
  const ready = !loading;

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <h1 data-testid="slipgen-title" className="flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
          <img src="/prizepicks.png" alt="" className="h-8 w-8 object-contain" /> Slip Generator
        </h1>
        <div className="flex items-center gap-2">
          <button data-testid="slipgen-refresh" onClick={load} disabled={loading} title="Refresh lines"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg border border-slate-700 text-white hover:bg-white/[0.06] disabled:opacity-50 transition-colors">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          <button data-testid="slipgen-generate" onClick={generate}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-white text-slate-950 text-sm font-semibold hover:bg-amber-200 hover:shadow-[0_0_18px_rgba(251,191,36,0.35)] disabled:opacity-50 transition-[background-color,box-shadow]">
            <Sparkles className="h-4 w-4" /> Generate slips
          </button>
        </div>
      </div>
      <SlipFilters f={f} set={setF} />
      <div data-testid="slipgen-count" className="text-xs font-mono text-slate-500">
        {ready ? `${legs.length} picks qualify · ${slips.length} slips` : "Loading PrizePicks lines…"}
      </div>
      <div className="space-y-3">
        {slips.map((s, i) => <SlipCard key={s.legs.map((l) => l.id).join()} s={s} n={i} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} onBet={onBet} />)}
        {ready && !slips.length && (
          <div data-testid="slipgen-empty" className="rounded-xl border border-dashed border-slate-800 py-16 text-center text-sm text-slate-500">
            Not enough picks pass these filters to build this slip. Try a lower edge or a smaller slip.
          </div>
        )}
      </div>
    </div>
  );
}
