import { edgeOf, tokenOf } from "../pages/PrizePicksFga";

export const POWER_3 = 6;
const POOL = 60;

// Every leg that passes the filters, best win chance first.
export const candidates = (byStat, f) => {
  const legs = [];
  for (const [stat, short] of f.stats) {
    for (const r of byStat[stat]?.rows || []) {
      const e = edgeOf(r.fanatics, r.model, f.side || "");
      const token = e && tokenOf(r, e.side);
      if (!token || e.edge < f.minEdge / 100) continue;
      legs.push({ ...r, id: `${stat}:${r.id}`, short, side: e.side, p: e.p, edge: e.edge, token });
    }
  }
  return legs.sort((a, b) => b.p - a.p);
};

// 3-pick power slips from the pool, ranked by EV (all three must hit, pays 6x).
export const buildSlips = (all, { noRepeat }, limit = 25) => {
  const legs = all.slice(0, POOL);
  const out = [];
  for (let i = 0; i < legs.length; i++)
    for (let j = i + 1; j < legs.length; j++)
      for (let k = j + 1; k < legs.length; k++) {
        const s = [legs[i], legs[j], legs[k]];
        if (new Set(s.map((l) => `${l.player}|${l.short}`)).size < 3) continue;
        if (noRepeat && new Set(s.map((l) => l.player)).size < 3) continue;
        const win = s[0].p * s[1].p * s[2].p;
        out.push({ legs: s, win, ev: win * POWER_3 - 1 });
      }
  out.sort((a, b) => b.ev - a.ev);
  if (!noRepeat) return out.slice(0, limit);
  // Each player appears in only one slip: take the best slip, then the best one without any used player, and so on.
  const used = new Set(), picked = [];
  for (const s of out) {
    if (picked.length >= limit) break;
    if (s.legs.some((l) => used.has(l.player))) continue;
    s.legs.forEach((l) => used.add(l.player));
    picked.push(s);
  }
  return picked;
};

export const slipLink = (s) => `https://app.prizepicks.com/?projections=${s.legs.map((l) => l.token).join(",")}`;
