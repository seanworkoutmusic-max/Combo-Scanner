import { DollarSign } from "lucide-react";
import { useApp } from "../../lib/appContext";

export const BetAmount = () => {
  const { betAmount, setBetAmount } = useApp();
  return (
    <label data-testid="bet-amount" title="Dollar amount placed on Kalshi when you tap Bet"
      className="flex items-center gap-1.5 h-9 rounded-lg border border-slate-600 bg-[#0E0E0E] px-2.5 text-sm text-slate-400 focus-within:border-white transition-colors">
      Bet <DollarSign className="h-3.5 w-3.5 text-slate-500" />
      <input data-testid="bet-amount-input" type="number" inputMode="decimal" min="1" step="1" value={betAmount} placeholder="0"
        onChange={(e) => { setBetAmount(e.target.value); localStorage.setItem("betAmount", e.target.value); }}
        className="w-14 bg-transparent font-mono font-semibold text-white outline-none placeholder:text-slate-600 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
    </label>
  );
};
