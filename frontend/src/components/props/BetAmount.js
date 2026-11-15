import { DollarSign } from "lucide-react";
import { useApp } from "../../lib/appContext";

export const BetAmount = () => {
  const { betAmount, setBetAmount, slippage, setSlippage } = useApp();
  return (
    <>
    <label data-testid="bet-amount" title="Dollar amount placed on Kalshi when you tap Bet"
      className="flex items-center gap-1.5 h-9 rounded-lg border border-slate-600 bg-[#0E0E0E] px-2.5 text-sm text-slate-400 focus-within:border-white transition-colors">
      Bet <DollarSign className="h-3.5 w-3.5 text-slate-500" />
      <input data-testid="bet-amount-input" type="number" inputMode="decimal" min="1" step="1" value={betAmount} placeholder="0"
        onChange={(e) => { setBetAmount(e.target.value); localStorage.setItem("betAmount", e.target.value); }}
        className="w-14 bg-transparent font-mono font-semibold text-white outline-none placeholder:text-slate-600 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
    </label>
    <label data-testid="bet-slippage" title="Still place the bet if the odds drop by up to this many points, e.g. 200 takes +1300 when you tapped at +1500"
      className="flex items-center gap-1.5 h-9 rounded-lg border border-slate-600 bg-[#0E0E0E] px-2.5 text-sm text-slate-400 focus-within:border-white transition-colors">
      Slippage
      <input data-testid="bet-slippage-input" type="number" inputMode="numeric" min="0" step="50" value={slippage} placeholder="0"
        onChange={(e) => { setSlippage(e.target.value); localStorage.setItem("slippage", e.target.value); }}
        className="w-14 bg-transparent font-mono font-semibold text-white outline-none placeholder:text-slate-600 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      <span className="text-xs text-slate-500">pts</span>
    </label>
    </>
  );
};
