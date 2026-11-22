import { useState } from "react";
import BetTracker from "./BetTracker";
import LiveTracker from "./LiveTracker";

const VIEWS = [["bets", "Today's bets"], ["live", "In-game"]];

// Your Bets with the in-game tracker as a second view.
export default function YourBets({ initial = "bets" }) {
  const [view, setView] = useState(initial);
  const pick = (v) => { setView(v); window.history.replaceState({}, "", v === "live" ? "/live" : "/bets"); };
  return (
    <div className="space-y-5">
      <div data-testid="your-bets-views" className="inline-flex h-10 rounded-lg border border-slate-700 p-0.5">
        {VIEWS.map(([v, l]) => (
          <button key={v} data-testid={`your-bets-view-${v}`} onClick={() => pick(v)}
            className={`flex items-center gap-1.5 px-4 rounded-md text-sm font-semibold transition-colors ${view === v ? "bg-white text-black" : "text-slate-400 hover:text-white"}`}>
            {v === "live" && <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />}{l}
          </button>
        ))}
      </div>
      {view === "live" ? <LiveTracker /> : <BetTracker />}
    </div>
  );
}
