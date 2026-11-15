import { useState } from "react";
import { toast } from "sonner";
import { placeKalshiBet, errMsg } from "./api";
import { fmtAmerican, probToAmerican } from "./ev";
import { useApp } from "./appContext";

const odds = (p) => fmtAmerican(probToAmerican(p));
const usd = (v) => `$${v.toFixed(2)}`;

// One-tap Kalshi betting with the signed-in user's linked key and the stake from the Bet $ box.
// If the price got worse, nothing is placed: the new price is shown and the next tap takes it.
// play = { id, tickers, price, player, url, track? }
export const useKalshiBet = () => {
  const { user, betAmount, goTo } = useApp();
  const [placing, setPlacing] = useState({});
  const [placed, setPlaced] = useState({});
  const [overrides, setOverrides] = useState({});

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
    const maxPrice = overrides[play.id] ?? play.price;
    setPlacing((m) => ({ ...m, [play.id]: true }));
    try {
      const r = await placeKalshiBet({ tickers: play.tickers, dollars, max_price: maxPrice });
      if (r.status === "price_changed") {
        setOverrides((m) => ({ ...m, [play.id]: r.price }));
        toast.error(`Price moved to ${odds(r.price)}. Tap Bet again to take it.`);
      } else if (r.status === "no_quotes") {
        toast.error("No Kalshi market maker quoted this combo right now. Try again in a moment.");
      } else if (["cancelled", "expired", "rejected"].includes(r.status)) {
        toast.error(`The market maker didn't confirm (${r.status}). Nothing was filled.`);
      } else {
        setPlaced((m) => ({ ...m, [play.id]: true }));
        const cost = r.cost ?? dollars, contracts = r.contracts || cost / r.price;
        toast.success(`${r.status === "executed" ? "Filled" : "Accepted"} · ${play.player} at ${odds(r.price)}`, {
          description: `${contracts.toFixed(2)} contracts · cost ${usd(cost)} · pays ${usd(contracts)}`,
          duration: 10000,
          action: play.track ? { label: "Track", onClick: () => play.track({ ...r, cost, contracts }) } : undefined,
        });
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPlacing((m) => ({ ...m, [play.id]: false }));
    }
  };
  return { place, placing, placed, overrides };
};
