import { useEffect, useState } from "react";
import { Loader2, Check, Search } from "lucide-react";
import { PlayerPhoto } from "./PlayerPhoto";

const STEPS = [
  "Pulling Kalshi combo markets…",
  "Asking market makers for live quotes…",
  "Pricing DraftKings same-game parlays…",
  "Devigging and ranking by EV…",
];

const POINTS = [
  "Fair odds devigged from DraftKings same-game parlay prices",
  "Live Kalshi order-book prices, not stale snapshots",
  "Every combo ranked by EV",
  "One-click Kalshi links and automated bet placement",
];

const EX = { name: "VJ Edgecombe", team: "PHI · BOS @ PHI", photo: "https://a.espncdn.com/i/headshots/nba/players/full/5124612.png",
  legs: ["10+ Points", "10+ Rebounds", "10+ Assists"], books: [["DraftKings", "+1100"]] };

const ExampleCard = () => (
  <div data-testid="scanner-example">
    <div className="mb-2 flex items-center justify-between text-xs"><span className="font-semibold text-white">Find lines like this</span></div>
    <div className="rounded-2xl border border-slate-800 bg-[#0E0E0E] overflow-hidden">
      <div className="p-4 space-y-4">
        <div className="flex items-start gap-3">
          <PlayerPhoto src={EX.photo} name={EX.name} size={40} />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="font-semibold text-white">{EX.name}</div>
            <div className="text-xs text-slate-500">{EX.team}</div>
          </div>
          <span className="rounded-md bg-[#00D992]/10 px-2 py-1 font-mono text-xs font-bold text-[#00D992]">+72.8% EV</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {EX.legs.map((l) => <span key={l} className="rounded-md border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300">{l}</span>)}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[["Kalshi odds", "+2131", "text-white"], ["Fair odds", "+1191", "text-white"], ["Edge", "+72.8%", "text-[#00D992]"]].map(([l, v, c]) => (
            <div key={l}><div className="text-[11px] text-slate-500">{l}</div><div className={`font-mono text-xl font-bold ${c}`}>{v}</div></div>
          ))}
        </div>
        <div className="grid grid-cols-4 gap-2">
          {EX.books.map(([b, v]) => <div key={b} className="leading-tight"><div className="text-[10px] text-slate-500">{b}</div><div className="font-mono text-xs font-semibold text-white">{v}</div></div>)}
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-slate-800 bg-[#00D992]/[0.06] px-4 py-2.5 text-xs text-slate-300">
        <span>$100 bet pays <b className="text-white">$2,231</b></span>
        <span>Expected profit <b className="text-[#00D992]">+$72.80</b> / bet</span>
      </div>
    </div>
  </div>
);

export const ScanReady = ({ onScan, games, label }) => (
  <div data-testid="scanner-ready" className="relative overflow-hidden px-6 sm:px-10 py-10 sm:py-12 scan-fade-in">
    <div className="relative grid lg:grid-cols-[1fr_minmax(0,400px)] gap-10 items-center">
      <div>
        <h3 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">Find mispriced Kalshi combos.</h3>
        <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-400">
          Kalshi combos often trade above their true odds. We devig DraftKings and rank every live Kalshi price by EV.
        </p>
        <ul className="mt-5 space-y-2">
          {POINTS.map((t) => <li key={t} className="flex items-start gap-2.5 text-sm text-slate-300"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[#00D992]" />{t}</li>)}
        </ul>
        <button data-testid="scanner-scan-btn" onClick={onScan}
          className="mt-7 inline-flex items-center gap-2.5 h-12 px-7 rounded-xl border border-[#00D992]/40 bg-[#00D992]/10 text-base font-semibold text-[#00D992] hover:bg-[#00D992]/20 hover:border-[#00D992]/60 hover:-translate-y-0.5 transition-[background-color,border-color,transform]">
          <Search className="h-4 w-4" strokeWidth={2.5} /> {label || `Scan all ${games ? `${games} ` : ""}games`}
        </button>
      </div>
      <ExampleCard />
    </div>
  </div>
);

export const ScanLoader = ({ progress }) => {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setStep((s) => (s + 1) % STEPS.length), 3200);
    return () => clearInterval(t);
  }, []);
  return (
    <div data-testid="scanner-loading" className="relative py-20 flex flex-col items-center scan-fade-in">
      <svg data-testid="scanner-trace" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
        <rect x="0" y="0" width="100%" height="100%" rx="12" pathLength="100" className="scan-trace" />
      </svg>
      <Loader2 data-testid="scanner-spinner" className="h-8 w-8 text-white animate-spin" />
      <div key={step} data-testid="scanner-loading-step" className="mt-5 text-sm text-slate-300 scan-fade-in">{STEPS[step]}</div>
      <p className="mt-2 text-xs font-mono text-slate-500">
        {progress ? `${progress.done} of ${progress.total} ${progress.unit} priced · plays show up as soon as the first game lands` : "Usually 10–40 seconds"}
      </p>
    </div>
  );
};
