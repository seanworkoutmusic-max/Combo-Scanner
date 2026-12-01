import { edgeOf, tokenOf, STATS } from "../pages/PrizePicksFga";
import { POWER, FLEX, ev, needs } from "../components/props/PPSlip";

const POOL = 60;
const BEAM = 400;

const mk = (kind, n) => {
  const table = kind === "power" ? { [n]: POWER[n] } : FLEX[n];
  return { id: `${kind}-${n}`, n, kind, table, label: `${n} Pick ${kind === "power" ? "Power" : "Flex"}`, need: needs(table, n) };
};
export const SLIP_TYPES = [mk("power", 2), mk("flex", 3), mk("power", 3), mk("flex", 4), mk("power", 4),
  mk("flex", 5), mk("power", 5), mk("flex", 6), mk("power", 6)];
export const slipType = (id) => SLIP_TYPES.find((t) => t.id === id) || SLIP_TYPES[2];
export const payoutText = (t) => Object.entries(t.table).sort((a, b) => b[0] - a[0]).map(([k, x]) => `${k}/${t.n} · ${x}x`).join("  ");

// Every leg from every market that passes the filters, best win chance first.
export const candidates = (byStat, f) => {
  const legs = [];
  for (const [stat, short] of STATS) {
    for (const r of byStat[stat]?.rows || []) {
      const e = edgeOf(r.fanatics, r.model, f.side || "");
      const token = e && tokenOf(r, e.side);
      if (!token || e.edge < f.minEdge / 100) continue;
      legs.push({ ...r, id: `${stat}:${r.id}`, short, side: e.side, p: e.p, edge: e.edge, token });
    }
  }
  return legs.sort((a, b) => b.p - a.p);
};

const fits = (combo, l, noRepeat) => !combo.some((c) => c.player === l.player && (noRepeat || c.short === l.short));

// Beam search over the best legs, ranked by slip EV for the chosen type.
const search = (all, t, noRepeat) => {
  const legs = all.slice(0, POOL);
  let beam = legs.map((l, i) => ({ idx: i, legs: [l], p: l.p }));
  for (let size = 2; size <= t.n; size++) {
    const next = [];
    for (const b of beam)
      for (let i = b.idx + 1; i < legs.length; i++)
        if (fits(b.legs, legs[i], noRepeat)) next.push({ idx: i, legs: [...b.legs, legs[i]], p: b.p * legs[i].p });
    beam = next.sort((a, b) => b.p - a.p).slice(0, size === t.n ? Infinity : BEAM);
  }
  return beam.map((b) => ({ legs: b.legs, win: b.p, ev: ev(t.table, b.legs.map((l) => l.p)), type: t })).sort((a, b) => b.ev - a.ev);
};

export const buildSlips = (all, { noRepeat, type }, limit = 25) => {
  const t = slipType(type);
  if (!noRepeat) return search(all, t, false).slice(0, limit);
  // Each player appears in only one slip: build the best slip, drop its players, repeat.
  const picked = [];
  let left = all;
  while (picked.length < limit) {
    const best = search(left, t, true)[0];
    if (!best) break;
    picked.push(best);
    const used = new Set(best.legs.map((l) => l.player));
    left = left.filter((l) => !used.has(l.player));
  }
  return picked;
};

export const slipLink = (s) => `https://app.prizepicks.com/?projections=${s.legs.map((l) => l.token).join(",")}`;
