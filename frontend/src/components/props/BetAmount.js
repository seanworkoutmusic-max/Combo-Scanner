import { useApp } from "../../lib/appContext";

const Field = ({ label, hint, testid, value, onChange, prefix, suffix, step }) => (
  <label data-testid={testid} title={hint} className="block px-2 pb-2 text-xs text-slate-400">
    {label}
    <span className="mt-1 flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-700 bg-[#0E0E0E] focus-within:border-white/60">
      {prefix && <span className="text-slate-500 text-sm">{prefix}</span>}
      <input data-testid={`${testid}-input`} type="number" inputMode="decimal" min="0" step={step} value={value} placeholder="0"
        onChange={(e) => onChange(e.target.value)}
        className="w-full bg-transparent font-mono text-sm font-semibold text-white outline-none placeholder:text-slate-600 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      {suffix && <span className="text-[11px] text-slate-500">{suffix}</span>}
    </span>
  </label>
);

// Bot Settings: bet size and slippage used by 1-click Kalshi bets.
export const BetAmount = () => {
  const { betAmount, setBetAmount, slippage, setSlippage } = useApp();
  return (
    <>
      <Field label="Bet size" testid="bet-amount" prefix="$" step="1" value={betAmount} hint="Dollar amount placed on Kalshi when you tap Bet"
        onChange={(v) => { setBetAmount(v); localStorage.setItem("betAmount", v); }} />
      <Field label="Slippage" testid="bet-slippage" suffix="pts" step="50" value={slippage}
        hint="Still place the bet if the odds drop by up to this many points, e.g. 200 takes +1300 when you tapped at +1500"
        onChange={(v) => { setSlippage(v); localStorage.setItem("slippage", v); }} />
    </>
  );
};
