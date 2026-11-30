import { kalshiFee } from "./ev";

export const BOOKS = ["DraftKings", "FanDuel", "BetMGM", "Caesars", "Fanatics", "BetRivers", "theScore Bet"];
export const BOOK_COLORS = {
  DraftKings: "#22C55E", FanDuel: "#3B82F6", BetMGM: "#EAB308", Caesars: "#EC4899",
  Fanatics: "#F97316", BetRivers: "#06B6D4", "theScore Bet": "#A3E635",
};

export const americanToProb = (a) => {
  const n = Number(a);
  if (!a || Number.isNaN(n) || (n > -100 && n < 100)) return null;
  return n > 0 ? 100 / (n + 100) : -n / (-n + 100);
};

const power = (p1, p2) => {
  let lo = 0.5, hi = 10;
  for (let i = 0; i < 80; i++) {
    const k = (lo + hi) / 2;
    if (p1 ** k + p2 ** k > 1) lo = k;
    else hi = k;
  }
  return p1 ** ((lo + hi) / 2);
};

// Fair prob of the YES side, given implied yes/no probs. Worst-case = lowest of the three.
export const devig = (pYes, pNo, method) => {
  const s = pYes + pNo;
  if (s <= 1) return pYes / s;
  const vals = { mult: pYes / s, add: Math.max(pYes - (s - 1) / 2, 0.0001), power: power(pYes, pNo) };
  return method === "worst" ? Math.min(vals.mult, vals.add, vals.power) : vals[method];
};

// One-sided price (e.g. an SGP): no opposite side exists, so strip the assumed hold directly.
export const devigOneSided = (pYes, holdPct) => pYes / (1 + (holdPct || 0) / 100);

export const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

export const evPct = (fair, price, fees) => {
  if (fair == null || price == null || price <= 0 || price >= 1) return null;
  return fair / (price + (fees ? kalshiFee(price) : 0)) - 1;
};

export const legLabel = (l) => (l.threshold ? `${l.threshold}+ ${l.market}` : l.market);

const NICK = {
  ATL: "hawks", BOS: "celtics", BKN: "nets", CHA: "hornets", CHI: "bulls", CLE: "cavaliers", DAL: "mavericks", DEN: "nuggets",
  DET: "pistons", GSW: "warriors", HOU: "rockets", IND: "pacers", LAC: "clippers", LAL: "lakers", MEM: "grizzlies", MIA: "heat",
  MIL: "bucks", MIN: "timberwolves", NOP: "pelicans", NYK: "knicks", OKC: "thunder", ORL: "magic", PHI: "76ers", PHX: "suns",
  POR: "trail-blazers", SAC: "kings", SAS: "spurs", TOR: "raptors", UTA: "jazz", WAS: "wizards",
};
const CITY = { LAC: "la", LAL: "la", GSW: "gs", SAS: "sa", NYK: "ny" };
const slugTeam = (t) => `${CITY[t] || t.toLowerCase()}-${NICK[t] || ""}`;

// Kalshi combos props page for the game a leg belongs to, e.g. /combos/games/chi-bulls-at-mil-bucks/props
export const kalshiGameUrl = (ticker) => {
  const m = (ticker || "").split("-")[1]?.match(/^\d{2}[A-Z]{3}\d{2}([A-Z]{3})([A-Z]{3})$/);
  if (!m || !NICK[m[1]] || !NICK[m[2]]) return "https://kalshi.com/combos/basketball/nba";
  return `https://kalshi.com/combos/games/${slugTeam(m[1])}-at-${slugTeam(m[2])}/props`;
};
// One-click link to the exact Kalshi combo market (falls back to the game's combos page)
export const kalshiComboUrl = (comboTicker, legTicker) => {
  if (!comboTicker) return kalshiGameUrl(legTicker);
  const event = comboTicker.split("-").slice(0, 2).join("-");
  return `https://kalshi.com/markets/kxmvecrosscategory/combo/${event}?marketTicker=${comboTicker}`;
};
// Game lines: moneyline team, spread "KC -3.5", total "Over 44.5".
export const gameLineLabel = (l) => (l.market === "Moneyline" ? `${l.team} ML` : l.market === "Spread" ? `${l.team} -${l.line}` : `Over ${l.line}`);
export const legOver = (l) => (l.ob_key != null ? gameLineLabel(l) : l.threshold ? `Over ${l.threshold - 0.5}` : "Yes");
