import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, Sparkles } from "lucide-react";
import { getPrizePicksProps, errMsg } from "../lib/api";
import { STATS } from "./PrizePicksFga";
import { buildSlips, candidates } from "../lib/slips";
import { SlipFilters } from "../components/props/SlipFilters";
import { SlipCard } from "../components/props/SlipCard";

const DEFAULTS = { minEdge: 10, side: "", stats: STATS.map(([k]) => k), noRepeat: true };
const saved = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("slip-filters")) }; } catch { return DEFAULTS; } };

export default function SlipGenerator() {
  const [byStat, setByStat] = useState({});
  const [loading, setLoading] = useState(false);
  const [f, setF] = useState(saved);
  const [applied, setApplied] = useState(saved);
  const [open, setOpen] = useState(0);

  const load = async () => {
    setLoading(true);
    await Promise.all(STATS.map(([k]) => getPrizePicksProps(k).then((d) => setByStat((m) => ({ ...m, [k]: d }))).catch((e) => toast.error(errMsg(e)))));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const generate = () => { setApplied(f); setOpen(0); localStorage.setItem("slip-filters", JSON.stringify(f)); };
  const legs = useMemo(() => candidates(byStat, { ...applied, stats: STATS.filter(([k]) => applied.stats.includes(k)) }), [byStat, applied]);
  const slips = useMemo(() => buildSlips(legs, applied), [legs, applied]);
  const ready = STATS.every(([k]) => byStat[k]);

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
          <button data-testid="slipgen-generate" onClick={generate} disabled={!f.stats.length}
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
        {slips.map((s, i) => <SlipCard key={s.legs.map((l) => l.id).join()} s={s} n={i} open={open === i} onToggle={() => setOpen(open === i ? -1 : i)} />)}
        {ready && !slips.length && (
          <div data-testid="slipgen-empty" className="rounded-xl border border-dashed border-slate-800 py-16 text-center text-sm text-slate-500">
            Not enough picks pass these filters to build a 3-pick slip. Try a lower edge or more stat types.
          </div>
        )}
      </div>
    </div>
  );
}
