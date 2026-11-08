import { useState } from "react";
import { toast } from "sonner";
import { placeKalshiBet, errMsg } from "./api";
import { fmtAmerican, probToAmerican } from "./ev";
import { BetDialog } from "../components/props/BetDialog";

const odds = (p) => fmtAmerican(probToAmerican(p));

// Bet slip flow: open(play) shows the dialog; placing uses the signed-in user's linked Kalshi key.
// play = { id, tickers, price, player, headshot, game, legs: [text], ev, ladder, url }
export const useKalshiBet = () => {
  const [play, setPlay] = useState(null);
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState({});
  const [overrides, setOverrides] = useState({});

  const open = (p) => setPlay({ ...p, price: overrides[p.id] ?? p.price, moved: p.id in overrides });

  const place = async (dollars) => {
    setBusy(true);
    try {
      const r = await placeKalshiBet({ tickers: play.tickers, dollars, max_price: play.price });
      if (r.status === "price_changed") {
        setOverrides((m) => ({ ...m, [play.id]: r.price }));
        setPlay((p) => ({ ...p, price: r.price, moved: true }));
        toast.error(`Price moved to ${odds(r.price)}. Check it and tap Bet again to take it.`);
      } else if (r.status === "no_quotes") {
        toast.error("No Kalshi market maker quoted this combo right now. Try again in a moment.");
      } else if (["cancelled", "expired", "rejected"].includes(r.status)) {
        toast.error(`The market maker didn't confirm (${r.status}). Nothing was filled.`);
      } else {
        setPlaced((m) => ({ ...m, [play.id]: true }));
        const msg = `${play.player}: $${(r.cost ?? dollars).toFixed(2)} at ${odds(r.price)}`;
        toast.success(r.status === "executed" ? `Filled · ${msg}` : `Order accepted, finishing on Kalshi · ${msg}`);
        setPlay(null);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const dialog = <BetDialog play={play} busy={busy} onClose={() => setPlay(null)} onPlace={place} />;
  return { open, dialog, placed, overrides, openId: play?.id };
};
