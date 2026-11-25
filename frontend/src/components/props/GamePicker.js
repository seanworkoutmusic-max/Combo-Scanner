import { Check, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { TeamLogo } from "./TeamLogo";

const teams = (code) => [code.slice(-6, -3), code.slice(-3)];
const tip = (g) => (g.start ? new Date(g.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "");

const Matchup = ({ code }) => {
  const [a, h] = teams(code);
  return <span className="flex items-center gap-1.5 font-mono"><TeamLogo team={a} size={15} />{a}<span className="font-sans text-[10px] text-slate-500">@</span>{h}<TeamLogo team={h} size={15} /></span>;
};

const Option = ({ on, onClick, testid, children }) => (
  <button data-testid={testid} onClick={onClick}
    className="flex w-full items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left hover:bg-white/[0.05] transition-colors">
    <Check className={`h-3.5 w-3.5 shrink-0 ${on ? "text-white" : "text-transparent"}`} />{children}
  </button>
);

// Picks one game to scan, or the whole slate.
export const GamePicker = ({ games, value, onChange }) => {
  const [open, setOpen] = useState(false);
  const pick = (v) => { setOpen(false); onChange(v); };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button data-testid="game-picker-btn" disabled={!games?.length}
          className="flex items-center gap-2 h-8 pl-2.5 pr-2 rounded-lg border border-slate-700 bg-[#0E0E0E] text-sm font-semibold text-white hover:border-white/60 disabled:opacity-50 transition-colors">
          {value ? <Matchup code={value} /> : "All games"}
          <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1.5 bg-[#141414] border-slate-700 text-white">
        <Option on={!value} onClick={() => pick("")} testid="game-picker-all">All games</Option>
        {(games || []).map((g) => (
          <Option key={g.code} on={value === g.code} onClick={() => pick(g.code)} testid={`game-picker-${g.code}`}>
            <Matchup code={g.code} /><span className="ml-auto text-[11px] font-mono text-slate-500">{tip(g)}</span>
          </Option>
        ))}
      </PopoverContent>
    </Popover>
  );
};
