import { STATS } from "../../pages/PrizePicksFga";

const SIDES = [["", "Mixed"], ["Over", "All overs"], ["Under", "All unders"]];
const seg = (on) => `h-8 px-3 rounded-md text-xs font-semibold transition-colors ${on ? "bg-white text-black" : "text-slate-400 hover:text-white"}`;

export const SlipFilters = ({ f, set }) => {
  const toggleStat = (k) => set({ ...f, stats: f.stats.includes(k) ? f.stats.filter((x) => x !== k) : [...f.stats, k] });
  return (
    <div data-testid="slip-filters" className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-[#161616] p-3">
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-400">
        Min edge
        <span className="flex items-center h-9 rounded-lg border border-slate-700 bg-[#121212] px-2.5">
          <input data-testid="slip-min-edge" type="number" step="1" value={f.minEdge}
            onChange={(e) => set({ ...f, minEdge: e.target.value === "" ? 0 : Number(e.target.value) })}
            className="w-12 bg-transparent font-mono text-sm text-white outline-none" />
          <span className="font-mono text-sm text-slate-500">%</span>
        </span>
      </label>
      <div data-testid="slip-side" className="inline-flex rounded-lg border border-slate-700 p-0.5">
        {SIDES.map(([v, l]) => <button key={l} data-testid={`slip-side-${l.replace(" ", "-").toLowerCase()}`} onClick={() => set({ ...f, side: v })} className={seg(f.side === v)}>{l}</button>)}
      </div>
      <div data-testid="slip-stats" className="inline-flex rounded-lg border border-slate-700 p-0.5">
        {STATS.map(([k, l]) => <button key={k} data-testid={`slip-stat-${l.toLowerCase()}`} onClick={() => toggleStat(k)} className={seg(f.stats.includes(k))}>{l}</button>)}
      </div>
      <button data-testid="slip-no-repeat" onClick={() => set({ ...f, noRepeat: !f.noRepeat })}
        className={`flex items-center gap-2 h-9 px-3 rounded-lg border text-xs font-semibold transition-colors ${f.noRepeat ? "border-white text-white" : "border-slate-700 text-slate-400 hover:text-white"}`}>
        <span className={`h-3.5 w-3.5 rounded-[4px] border ${f.noRepeat ? "bg-white border-white" : "border-slate-500"}`} /> No repeat players
      </button>
    </div>
  );
};
