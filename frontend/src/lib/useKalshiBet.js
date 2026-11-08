import { useState } from "react";
import { toast } from "sonner";
import { placeKalshiBet, errMsg } from "./api";
import { fmtAmerican, probToAmerican } from "./ev";
import { useApp } from "./appContext";

const odds = (p) => fmtAmerican(probToAmerican(p));

// Places a Kalshi combo bet with the signed-in user's linked key. `id` identifies the play on the page.
export const useKalshiBet = () => {
  const { user, betAmount, goTo } = useApp();
  const [placing, setPlacing] = useState({});
  const [placed, setPlaced] = useState({});
  const [overrides, setOverrides] = useState({});

  const place = async ({ id, tickers, price, label, url }) => {
    if (!user?.kalshi_linked) {
      toast("Link your Kalshi account to bet from here", { action: { label: "Link", onClick: () => goTo("account") } });
      window.open(url, "_blank", "noopener");
      return;
    }
    const dollars = Number(betAmount);
    if (!(dollars > 0)) {
      toast.error("Enter a bet amount first");
      document.querySelector('[data-testid="bet-amount-input"]')?.focus();
      return;
    }
    const maxPrice = overrides[id] ?? price;
    setPlacing((m) => ({ ...m, [id]: true }));
    try {
      const r = await placeKalshiBet({ tickers, dollars, max_price: maxPrice });
      if (r.status === "price_changed") {
        setOverrides((m) => ({ ...m, [id]: r.price }));
        toast.error(`Price moved to ${odds(r.price)} (was ${odds(maxPrice)}). Tap Bet again to take it.`);
      } else if (r.status === "no_quotes") {
        toast.error("No Kalshi market maker quoted this combo right now. Try again in a moment.");
      } else if (["cancelled", "expired", "rejected"].includes(r.status)) {
        toast.error(`The market maker didn't confirm (${r.status}). Nothing was filled.`);
      } else {
        setPlaced((m) => ({ ...m, [id]: true }));
        const msg = `${label}: $${(r.cost ?? dollars).toFixed(2)} at ${odds(r.price)}`;
        r.status === "executed" ? toast.success(`Filled · ${msg}`) : toast.success(`Order accepted, finishing on Kalshi · ${msg}`);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPlacing((m) => ({ ...m, [id]: false }));
    }
  };
  return { place, placing, placed, overrides };
};
