import { useState } from "react";
import { toast } from "sonner";
import { placeKalshiBet, errMsg } from "./api";
import { fmtAmerican, probToAmerican } from "./ev";
import { useApp } from "./appContext";

const odds = (p) => fmtAmerican(probToAmerican(p));
const usd = (v) => `$${v.toFixed(2)}`;
// worst price to accept: the tapped odds minus `slip` American-odds points (+1500 with 200 -> +1300)
const withSlippage = (p, slip) => {
  if (!(slip > 0)) return p;
  const a = probToAmerican(p) - slip;
  const n = a >= 100 ? null : a > -100 ? 200 - a : -a;  // below +100 continue into minus odds (+50 -> -150)
  const prob = n == null ? 100 / (a + 100) : n / (n + 100);
  return Math.min(Math.max(prob, p), 0.99);
};

// One-tap Kalshi betting with the signed-in user's linked key and the stake from the Bet $ box.
// If the price got worse, nothing is placed: the new price is shown and the next tap takes it.
// play = { id, tickers, price, player, url, track? }
export const useKalshiBet = () => {
  const { user, betAmount, slippage, goTo } = useApp();
  const [placing, setPlacing] = useState({});
  const [placed, setPlaced] = useState({});
  const [overrides, setOverrides] = useState({});
  const [placedPlayers, setPlacedPlayers] = useState(new Set());

  const place = async (play) => {
    if (!user || !user.kalshi_linked) {
      toast(user ? "Link your Kalshi account to bet from here" : "Sign in to place bets from the site", {
        action: { label: user ? "Link" : "Sign in", onClick: () => goTo("account") } });
      window.open(play.url, "_blank", "noopener");
      return;
    }
    const dollars = Number(betAmount);
    if (!(dollars > 0)) {
      toast.error("Enter a bet amount first");
      document.querySelector('[data-testid="bet-amount-input"]')?.focus();
      return;
    }
    const shown = overrides[play.id] ?? play.price;
    const maxPrice = withSlippage(shown, Number(slippage));
    setPlacing((m) => ({ ...m, [play.id]: true }));
    try {
      const r = await placeKalshiBet({ tickers: play.tickers, dollars, max_price: maxPrice });
      if (r.status === "price_changed") {
        setOverrides((m) => ({ ...m, [play.id]: r.price }));
        toast.error(`Price moved to ${odds(r.price)}${slippage > 0 ? `, past your ${slippage}-pt slippage` : ""}. Tap Bet again to take it.`);
      } else if (r.status === "no_quotes") {
        toast.error("No Kalshi market maker quoted this combo right now. Try again in a moment.");
      } else if (["cancelled", "expired", "rejected"].includes(r.status)) {
        toast.error(`The market maker didn't confirm (${r.status}). Nothing was filled.`);
      } else {
        setPlaced((m) => ({ ...m, [play.id]: true }));
        const cost = r.cost ?? dollars, contracts = r.contracts || cost / r.price;
        if (play.playerKey) setPlacedPlayers((s) => new Set(s).add(play.playerKey));
        if (play.track) play.track({ ...r, cost, contracts });  // every one-tap bet is logged in Your Bets
        toast.success(`${r.status === "executed" ? "Filled" : "Accepted"} · ${play.player} at ${odds(r.price)}${r.price > shown + 0.0005 ? ` (was ${odds(shown)})` : ""}`, {
          description: `${contracts.toFixed(2)} contracts · cost ${usd(cost)} · pays ${usd(contracts)}`,
          duration: 10000,
        });
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPlacing((m) => ({ ...m, [play.id]: false }));
    }
  };
  return { place, placing, placed, overrides, placedPlayers };
};
