// Turns sportsbook player props into fantasy projections (Yahoo default scoring).
// Each book's main over/under line is devigged into an expected stat; books are combined by median.

export const SCORING = { pass_yds: 0.04, pass_td: 4, int: -1, rush_yds: 0.1, rec_yds: 0.1, td: 6 };
export const K_BONUS = 1.12; // kicking-points props count every FG as 3; Yahoo pays 4-5 on 40+ yarders

const CV = { pass_yds: 0.28, rush_yds: 0.55, rec_yds: 0.6, rec: 0.45, kp: 0.4 };
const FLOOR = { pass_yds: 150, rush_yds: 15, rec_yds: 15, rec: 2, kp: 5 };
const POISSON = new Set(["pass_td", "int", "td"]);
const SKIP = ["quarter", "1st", "2nd", "3rd", "4th", "half", "longest", "first", "last", "alt", "+", " and ", "&", "milestone", "season", "drive"];

// Names that books and ESPN spell differently -> one shared key.
const ALIASES = {
  "marquise brown": "hollywood brown", "gabriel davis": "gabe davis", "joshua palmer": "josh palmer",
  "chigoziem okonkwo": "chig okonkwo", "nathaniel dell": "tank dell", "cameron ward": "cam ward",
  "joshua downs": "josh downs", "kenneth gainwell": "kenny gainwell", "william fuller": "will fuller",
  "mitchell trubisky": "mitch trubisky", "demario douglas": "pop douglas",
};

export function normName(n) {
  let s = (n || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "");
  s = s.split(/\s+/).filter((w) => w && !["jr", "sr", "ii", "iii", "iv", "v"].includes(w)).join(" ");
  return ALIASES[s] || s;
}

export function statOf(market) {
  const m = (market || "").toLowerCase();
  if (m.includes("anytime") && (m.includes("touchdown") || m.includes(" td"))) return "atd";
  if (SKIP.some((s) => m.includes(s))) return null;
  if (m.includes("kicking points")) return "kp";
  if (m.includes("passing yards") || m.includes("pass yards")) return "pass_yds";
  if ((m.includes("passing") || m.includes("pass")) && (m.includes("touchdown") || m.includes("tds"))) return "pass_td";
  if (m.includes("touchdown") && !["pass", "rushing", "receiving", "defense", "return", "kick"].some((w) => m.includes(w))) return "td";
  if (m.includes("interception") && !m.includes("defense")) return "int";
  if (m.includes("rushing yards") || m.includes("rush yards")) return "rush_yds";
  if (m.includes("receiving yards") || m.includes("rec yards")) return "rec_yds";
  if (m.includes("receptions")) return "rec";
  return null;
}

export function americanProb(a) {
  const v = Number(String(a ?? "").replace("+", ""));
  if (!Number.isFinite(v) || (v > -100 && v < 100)) return null;
  return v > 0 ? 100 / (v + 100) : -v / (-v + 100);
}

// Inverse standard normal CDF (Acklam's approximation).
function invNorm(p) {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
  const q = p - 0.5, r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function poissonOver(lam, line) {
  const k = Math.floor(line);
  let cdf = 0, term = Math.exp(-lam);
  for (let i = 0; i <= k; i++) { cdf += term; term *= lam / (i + 1); }
  return 1 - cdf;
}

// Expected value of a stat from its main line and the devigged chance of the Over.
export function expected(stat, line, pOver) {
  const p = Math.min(Math.max(pOver, 0.03), 0.97);
  if (POISSON.has(stat)) {
    let lo = 0, hi = 10;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (poissonOver(mid, line) < p) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  const sigma = CV[stat] * Math.max(line, FLOOR[stat]);
  return Math.max(0, line + invNorm(p) * sigma);
}

// odds: [{o, ev}] for one book -> { key: { name, event, stat: value } }
export function bookProjection(odds) {
  const sides = new Map(), atd = {}, names = {}, events = {};
  for (const { o, ev } of odds) {
    const stat = statOf(o.market);
    if (!stat) continue;
    const sel = o.selection || {};
    const name = (o.player && o.player.name) || sel.name;
    const side = sel.side;
    const p = americanProb(o.price);
    if (!name || p == null) continue;
    const key = normName(name);
    names[key] ??= name;
    events[key] ??= ev;
    if (stat === "atd") {
      if (side == null || side === "Yes" || side === "Over" || side === name) (atd[key] ??= {}).yes = p;
      else if (side === "No" || side === "Under") (atd[key] ??= {}).no = p;
      continue;
    }
    const line = Number(sel.line);
    if (sel.line == null || !Number.isFinite(line) || (side !== "Over" && side !== "Under")) continue;
    const k = `${key}|${stat}|${line}`;
    if (!sides.has(k)) sides.set(k, { key, stat, line });
    sides.get(k)[side] = p;
  }
  const best = {};
  for (const s of sides.values()) {
    if (s.Over == null || s.Under == null) continue;
    const fair = s.Over / (s.Over + s.Under);
    const d = Math.abs(fair - 0.5);
    const bk = `${s.key}|${s.stat}`;
    if (!best[bk] || d < best[bk].d) best[bk] = { ...s, d, fair };
  }
  const out = {};
  for (const b of Object.values(best)) (out[b.key] ??= { name: names[b.key], event: events[b.key] })[b.stat] = expected(b.stat, b.line, b.fair);
  for (const [key, s] of Object.entries(atd)) {
    if (s.yes == null) continue;
    const fair = s.no != null ? s.yes / (s.yes + s.no) : s.yes / 1.08; // one-sided: strip a typical hold
    (out[key] ??= { name: names[key], event: events[key] }).td = -Math.log(1 - Math.min(Math.max(fair, 0), 0.95));
  }
  return out;
}

export function points(stats, pos, rec = 1) {
  if (pos === "K") return (stats.kp || 0) * K_BONUS;
  return Object.entries(SCORING).reduce((a, [k, v]) => a + (stats[k] || 0) * v, 0) + (stats.rec || 0) * rec;
}

export function guessPos(stats) {
  if ("pass_yds" in stats) return "QB";
  if ("kp" in stats) return "K";
  return (stats.rush_yds || 0) > (stats.rec_yds || 0) ? "RB" : "WR";
}

const median = (xs) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const TEAM_ALIAS = { WAS: "WSH", JAC: "JAX", LA: "LAR", OAK: "LV" };

// perBook: { bookLabel: bookProjection(...) }, espn: { key: {pos, team, headshot} }
export function combine(perBook, espn) {
  const merged = {};
  for (const [book, proj] of Object.entries(perBook)) {
    for (const [key, row] of Object.entries(proj)) {
      const m = (merged[key] ??= { name: row.name, event: row.event, vals: {}, books: new Set() });
      m.books.add(book);
      for (const [k, v] of Object.entries(row)) if (k !== "name" && k !== "event") (m.vals[k] ??= []).push(v);
    }
  }
  const players = [];
  for (const [key, m] of Object.entries(merged)) {
    const stats = Object.fromEntries(Object.entries(m.vals).map(([k, v]) => [k, Math.round(median(v) * 100) / 100]));
    const info = espn[key] || {};
    const pos = info.pos || guessPos(stats);
    if (pos === "QB" && !("pass_yds" in stats)) continue; // backup QB with only a rushing or TD line
    const ev = m.event || {};
    const home = TEAM_ALIAS[ev.home] || ev.home, away = TEAM_ALIAS[ev.away] || ev.away;
    let team = info.team ? TEAM_ALIAS[info.team] || info.team : null, opp = null, atHome = null;
    if (team === home) { opp = away; atHome = true; } else if (team === away) { opp = home; atHome = false; } else team = null;
    players.push({ key, name: m.name, pos, team, opp, home: atHome, kickoff: ev.date || null, headshot: info.headshot || null,
      stats, books: [...m.books].sort(), pts: Math.round(points(stats, pos) * 100) / 100 });
  }
  return players.sort((a, b) => b.pts - a.pts);
}
