import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw, ExternalLink, Plus, Check, Search } from "lucide-react";
import { BetButton } from "../components/props/BetButton";
import { useKalshiBet } from "../lib/useKalshiBet";
import { GamePicker } from "../components/props/GamePicker";
import { ComboFilter } from "../components/props/ComboFilter";
import { ScanLoader, ScanReady } from "../components/props/ScanStage";
import { SlateCards } from "../components/props/ScannerOverview";
import { getScannerBoard, getScannerGames, getBets, addBet, errMsg, fillScannerSgp } from "../lib/api";
import { getStake } from "./BetTracker";
import { probToAmerican } from "../lib/ev";

const parseOdds = (v) => (v.trim() === "" || Number.isNaN(Number(v)) ? null : Number(v));
import { PlayerPhoto } from "../components/props/PlayerPhoto";
import { GameLabel } from "../components/props/TeamLogo";
import { PriceTag } from "../components/props/MarketList";
import { kalshiComboUrl, americanToProb, devigOneSided, evPct } from "../lib/slip";

const BOOKS = [["fd", "FanDuel"], ["dk", "DraftKings"]];
const SGP_BOOKS = [["fd", "FanDuel"], ["dk", "DraftKings"], ["fan", "Fanatics"], ["mgm", "BetMGM"], ["hr", "Hard Rock"]];
const HEAD_LOGOS = { Kalshi: "/kalshi.png", FD: "/fd.png", DK: "/dk.png", FanDuel: "/fd.png", DraftKings: "/dk.png", Fanatics: "/fanatics.png", BetMGM: "/betmgm.png", "Hard Rock": "/hardrock.png" };

const fmt = (v) => (v == null ? null : v > 0 ? `+${v}` : `${v}`);

export const fairFrom = (books, hold) => {
  const ps = Object.values(books || {}).map((v) => americanToProb(fmt(v))).filter((p) => p != null).map((p) => devigOneSided(p, hold));
  return ps.length ? ps.reduce((a, x) => a + x, 0) / ps.length : null;
};

// Straight average of the book prices (implied probability averaged, hold still in), as American odds.
const marketAvg = (books) => {
  const ps = Object.values(books || {}).map((v) => americanToProb(fmt(v))).filter((p) => p != null);
  return ps.length ? probToAmerican(ps.reduce((a, x) => a + x, 0) / ps.length) : null;
};

const EvCell = ({ ev, testid }) => (
  <div data-testid={testid} className={`font-mono text-sm font-bold ${ev > 0 ? "text-emerald-400" : "text-red-400"}`}>
    {`${ev > 0 ? "+" : ""}${(ev * 100).toFixed(1)}%`}
  </div>
);

const Odds = ({ v, testid }) => (
  <td data-testid={testid} className={`py-3 px-4 text-right font-mono text-sm ${v != null ? "text-white font-semibold" : "text-slate-600"}`}>{fmt(v) || "—"}</td>
);

const betKey = (code, legs) => `${code}|${legs.map((l) => l.ticker).join(",")}`;

const COMBOS = [
  ["10", "10+ pts triple-double"],
  ["p10r10", "10+ pts & 10+ reb"], ["p10r8", "10+ pts & 8+ reb"], ["p10r6", "10+ pts & 6+ reb"],
  ["p10a10", "10+ pts & 10+ ast"], ["p8a8", "8+ pts & 8+ ast"], ["p6a8", "6+ pts & 8+ ast"], ["p6a6", "6+ pts & 6+ ast"],
  ["ra10", "10+ reb & 10+ ast"], ["ra8", "8+ reb & 8+ ast"], ["ra6", "6+ reb & 6+ ast"], ["ra4", "4+ reb & 4+ ast"],
];
const LEG_SHORT = { Points: "PTS", Rebounds: "REB", Assists: "AST" };
const pickParams = (k) => {
  const [, p, r, rb, as] = k.match(/^(?:p?(\d+))?(?:ra(\d+))?(?:r(\d+))?(?:a(\d+))?$/);
  return { td_pts: p ? Number(p) : undefined, ra: r ? Number(r) : undefined, reb: rb ? Number(rb) : undefined, ast: as ? Number(as) : undefined };
};

const Row = ({ r, format, i, tdPts, sgpBooks, tdBooks, tracked, playerTracked, onTrack, bet }) => {
  const slug = r.key.replace(/\s/g, "-");
  const legs = r.combos[0].legs;
  return (
    <tr data-testid={`scanner-row-${slug}`} style={{ animationDelay: `${Math.min(i, 14) * 90}ms` }} className={`row-flip ${i < 3 ? "row-flip-top" : ""} border-t border-slate-800/70 hover:bg-white/[0.03] transition-colors`}>
      <td className="py-3 px-4 sticky left-0 z-10 bg-[#181818]">
        <div className="flex items-center gap-3">
          <button data-testid={`track-bet-${slug}`} onClick={() => onTrack(r)} disabled={tracked} title={tracked ? "Saved in Your Bets" : "Track this bet"}
            className={`h-8 w-8 shrink-0 grid place-items-center rounded-md border transition-colors ${tracked ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400" : "border-slate-700 text-slate-400 hover:text-white hover:border-white/50 hover:bg-white/[0.05]"}`}>
            {tracked ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          </button>
          <PlayerPhoto src={r.headshot} name={r.name} size={34} />
          <div className="leading-tight">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-white whitespace-nowrap">
              {r.name}
              {playerTracked?.length > 0 && (
                <span data-testid={`player-tracked-${slug}`} title={`Already tracked: ${playerTracked.join(", ")}`}
                  className="inline-flex items-center gap-0.5 h-4 px-1.5 rounded-full border border-emerald-500/50 bg-emerald-500/10 text-[10px] font-semibold text-emerald-400">
                  <Check className="h-2.5 w-2.5" /> Tracked
                </span>
              )}
            </div>
            {r.combos[0].now ? (
              <div data-testid={`live-now-${slug}`} className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                <span className="text-slate-500">{r.team}</span> · {r.combos[0].now.Points} PTS · {r.combos[0].now.Rebounds} REB · {r.combos[0].now.Assists} AST
              </div>
            ) : <div className="text-[11px] font-mono text-slate-500">{r.team}</div>}
          </div>
        </div>
      </td>
      <td className="py-3 px-4 text-right text-sm font-semibold text-slate-300 whitespace-nowrap">
        <a data-testid={`game-link-${slug}`} href={kalshiComboUrl(r.combos[0].live?.market_ticker, legs[0].ticker)} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 hover:text-white transition-colors">
          <GameLabel code={r.game.code} size={16} /><ExternalLink className="h-3 w-3 text-slate-500" />
        </a>
        {r.combos[0].now && (
          <div className="flex items-center justify-end gap-1 text-[10px] font-mono text-red-400"><span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse" />{r.combos[0].now.clock}</div>
        )}
      </td>
      <td className="py-3 px-4 text-right">
        <span data-testid={`td-${slug}`} className="font-mono text-base font-bold text-white"><PriceTag p={r.price} format={format} /></span>
        {r.comboLabel && <div data-testid={`combo-label-${slug}`} className="text-[10px] font-mono text-slate-400 whitespace-nowrap">{r.combos[0].legs.map((l) => `${l.threshold}+ ${LEG_SHORT[l.market] || l.market}`).join(" · ")}</div>}
        {legs[0].market === "Points" && legs[0].threshold !== (r.comboLabel ? r.pts : tdPts) && <div data-testid={`td-leg-note-${slug}`} className="text-[10px] font-mono text-amber-400">{legs[0].threshold}+ pts (lowest Kalshi line)</div>}
      </td>
      {tdBooks.map(([b]) => <Odds key={b} v={r.books[b]} testid={`${b}-td-${slug}`} />)}
      {sgpBooks.map(([b]) => <Odds key={b} v={r.sgp?.[b]} testid={`${b}-sgp-${slug}`} />)}
      <td className="py-3 px-4 text-right"><EvCell ev={r.ev} testid={`ev-td-${slug}`} /></td>
      <td className="py-3 pl-2 pr-3 text-right">
        <BetButton testid={`bet-link-${slug}`} url={kalshiComboUrl(r.combos[0].live?.market_ticker, legs[0].ticker)} {...bet} />
      </td>
    </tr>
  );
};

const SHORT = { fd: "FD", dk: "DK", fan: "FAN", mgm: "MGM", hr: "HR" };

const MobileCard = ({ r, format, tdPts, sgpBooks, tdBooks, tracked, onTrack, bet }) => {
  const slug = r.key.replace(/\s/g, "-");
  const legs = r.combos[0].legs;
  const url = kalshiComboUrl(r.combos[0].live?.market_ticker, legs[0].ticker);
  const books = [...tdBooks.map(([b]) => [`${SHORT[b]} TD`, r.books[b]]), ...sgpBooks.map(([b]) => [SHORT[b], r.sgp?.[b]])].filter(([, v]) => v != null);
  return (
    <div data-testid={`scanner-card-${slug}`} className="border-t border-slate-800/70 px-3.5 py-3 first:border-t-0">
      <div className="flex items-center gap-2.5">
        <button data-testid={`card-track-${slug}`} onClick={() => onTrack(r)} disabled={tracked}
          className={`h-7 w-7 shrink-0 grid place-items-center rounded-md border ${tracked ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-400" : "border-slate-700 text-slate-400"}`}>
          {tracked ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
        </button>
        <PlayerPhoto src={r.headshot} name={r.name} size={32} />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-sm font-semibold text-white">{r.name}</div>
          <div className="flex items-center gap-1 text-[11px] text-slate-400"><GameLabel code={r.game.code} size={12} /></div>
          {(r.comboLabel || legs[0].threshold !== (r.comboLabel ? r.pts : tdPts)) && (
            <div className="text-[10px] font-mono text-slate-500">{legs.map((l) => `${l.threshold}+ ${LEG_SHORT[l.market] || l.market}`).join(" · ")}</div>
          )}
        </div>
        <div className="text-right leading-tight">
          <div data-testid={`card-kalshi-${slug}`} className="font-mono text-sm font-bold text-white"><PriceTag p={r.price} format={format} /></div>
          <EvCell ev={r.ev} testid={`card-ev-${slug}`} />
        </div>
        <BetButton testid={`card-bet-${slug}`} url={url} small {...bet} />
      </div>
      {books.length > 0 && (
        <div data-testid={`card-books-${slug}`} className="mt-2 flex flex-wrap gap-1.5 pl-[74px]">
          {books.map(([l, v]) => (
            <span key={l} className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px]">
              <span className="text-slate-500">{l} </span><span className={v != null ? "text-white" : "text-slate-600"}>{fmt(v) || "—"}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export default function DDScanner({ settings }) {
  const format = settings.fees ? "fee" : "raw";
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [scanId, setScanId] = useState(0);
  const [live, setLive] = useState(false);
  const [minOdds, setMinOdds] = useState("");
  const [maxOdds, setMaxOdds] = useState("");
  const [sel, setSel] = useState(["10"]);
  const [game, setGame] = useState("");
  const [progress, setProgress] = useState(null);
  const selRef = useRef(sel);
  selRef.current = sel;
  const all = sel.length > 1;
  const selKey = sel.join();
  const { td_pts: tdPts, ra, reb, ast } = all ? {} : pickParams(sel[0]);
  const reqId = useRef(0);
  const [scanning, setScanning] = useState(null);
  const [scannedGames, setScannedGames] = useState(null);
  const [slate, setSlate] = useState(null);
  const slateRef = useRef(null);
  slateRef.current = slate;
  useEffect(() => {
    getScannerGames().then((gs) => {
      const k = gs.filter((g) => g.kalshi);
      setSlate(k.filter((g) => g.date === k[0]?.date));
    }).catch(() => setSlate([]));
  }, []);

  const load = useCallback(async (gameArg) => {
    const game = typeof gameArg === "string" ? gameArg : undefined;
    const id = ++reqId.current;
    setLoading(true);
    setScanning(game || "all");
    setScannedGames(game ? [game] : "all");
    const combos = all ? COMBOS.filter(([k]) => selRef.current.includes(k)) : [[null, null]];
    const codes = game ? [game] : slateRef.current?.length ? slateRef.current.map((g) => g.code) : [undefined];
    const jobs = combos.flatMap(([k, label]) => codes.map((code) => ({ k, label, code })));  // one small board per game, merged as each lands
    setProgress({ done: 0, total: jobs.length, unit: codes.length > 1 ? "games" : "combos" });
    let acc = null;
    const seen = new Set();
    const run = async ({ k, label, code }) => {
      const params = k ? pickParams(k) : { td_pts: tdPts || undefined, ra: ra || undefined, reb: reb || undefined, ast: ast || undefined };
      try {
        const d = await getScannerBoard({ ...params, live: live || undefined, game: code });
        if (id !== reqId.current) return;
        if (code) seen.add(code);
        const players = d.players.map((p) => (k ? { ...p, comboLabel: label, pts: params.td_pts } : p));
        // Merge by player+combo so a second pass updates rows instead of duplicating them.
        const pid = (p) => `${p.game.code}|${p.key}|${p.combos[0].legs.map((l) => l.ticker).join(",")}`;
        const byId = new Map((acc?.players || []).map((p) => [pid(p), p]));
        players.forEach((p) => { const old = byId.get(pid(p)); byId.set(pid(p), old ? { ...p, sgp: { ...(old.sgp || {}), ...(p.sgp || {}) } } : p); });
        acc = { games: code ? seen.size : d.games, updated_at: d.updated_at,
          books: { ...d.books, sgp_pending: d.books?.sgp_pending || 0 }, players: [...byId.values()] };
        setScanId(id);
        setData(acc);
      } catch (e) {
        if (id === reqId.current) toast.error(`${label || code || "Scan"}: ${errMsg(e)}`);
      }
      if (id === reqId.current) setProgress((pr) => pr && ({ ...pr, done: pr.done + 1 }));
    };
    const priced = (p) => Object.keys(p.sgp || {}).length > 0;
    // Keep pricing combos DraftKings hadn't answered yet, so every game fills in (no manual "Load more").
    const fillAll = async () => {
      let players = acc?.players || [];
      for (let round = 0; round < 30 && id === reqId.current; round++) {
        const idx = players.map((p, i) => (priced(p) ? -1 : i)).filter((i) => i >= 0);
        if (!idx.length) break;
        setProgress({ done: players.length - idx.length, total: players.length, unit: "combos (DraftKings)" });
        let r;
        try {
          r = await fillScannerSgp({ live, items: idx.map((i) => ({ code: players[i].game.code, player: players[i].key, legs: players[i].combos[0].legs.map((l) => ({ market: l.market, threshold: l.threshold })) })) });
        } catch { break; }
        if (id !== reqId.current) return;
        const got = new Map(idx.map((i, j) => [i, r.sgp[j] || {}]));
        players = players.map((p, i) => (got.has(i) ? { ...p, sgp: { ...(p.sgp || {}), ...got.get(i) } } : p));
        acc = { ...acc, books: { ...acc.books, sgp_pending: r.pending }, players };
        setData(acc);
        if (!r.pending && ![...got.values()].some((x) => Object.keys(x).length)) break;  // the rest aren't offered by DraftKings
      }
    };
    // Two passes: Kalshi market makers often skip the first quote request on a cold scan, the second picks those combos up.
    for (let pass = 0; pass < (jobs.length > 1 ? 2 : 1) && id === reqId.current; pass++) {
      setProgress({ done: 0, total: jobs.length, unit: pass ? "games (2nd pass)" : codes.length > 1 ? "games" : "combos" });
      const queue = [...jobs];
      await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, async () => { while (queue.length) await run(queue.shift()); }));
      await fillAll();
    }
    if (id === reqId.current) {
      if (!acc) setData({ players: [], games: codes.length, updated_at: new Date().toISOString() });
      setLoading(false); setProgress(null); setScanning(null);
    }
  }, [all, ra, reb, ast, tdPts, live, selKey]);

  useEffect(() => { reqId.current++; setData(null); setLoading(false); setProgress(null); setScanning(null); setScannedGames(null); }, [load]);
  const scan = () => load(game || undefined);
  const pickGame = (g) => { setGame(g); load(g || undefined); };

  const [filling, setFilling] = useState(false);
  const fill = async () => {
    const id = reqId.current;
    const players = data?.players || [];
    setFilling(true);
    try {
      const r = await fillScannerSgp({ live, items: players.map((p) => ({ code: p.game.code, player: p.key, legs: p.combos[0].legs.map((l) => ({ market: l.market, threshold: l.threshold })) })) });
      if (id !== reqId.current) return;
      const added = r.sgp.reduce((n, s, i) => n + Object.keys(s).filter((b) => players[i].sgp?.[b] == null).length, 0);
      setData((d) => ({ ...d, books: { ...d.books, sgp_pending: r.pending },
        players: d.players.map((p, i) => ({ ...p, sgp: { ...(p.sgp || {}), ...(r.sgp[i] || {}) } })) }));
      toast.success(added ? `Added ${added} more book price${added === 1 ? "" : "s"}` : "No new book prices yet, try again in a minute");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setFilling(false);
    }
  };

  const [tracked, setTracked] = useState(new Set());
  const [trackedPlayers, setTrackedPlayers] = useState({});
  const addPlayer = (code, name, combo) => setTrackedPlayers((m) => ({ ...m, [`${code}|${name}`]: [...(m[`${code}|${name}`] || []), combo] }));
  useEffect(() => {
    getBets().then((bs) => {
      setTracked(new Set(bs.map((b) => betKey(b.game_code, b.legs))));
      bs.forEach((b) => addPlayer(b.game_code, b.player, b.combo));
    }).catch(() => {});
  }, []);
  const onTrack = async (r, fill = {}) => {
    const c = r.combos[0];
    const k = betKey(r.game.code, c.legs);
    setTracked((s) => new Set(s).add(k));
    addPlayer(r.game.code, r.name, c.name);
    try {
      await addBet({
        player: r.name, team: r.team, headshot: r.headshot, game_code: r.game.code, game_label: r.game.label, combo: c.name,
        legs: c.legs.map((l) => ({ ticker: l.ticker, market: l.market, threshold: l.threshold })),
        price: fill.price ?? r.price, books: { ...r.books, ...Object.fromEntries(Object.entries(r.sgp || {}).map(([b, v]) => [`${b}_sgp`, v])) },
        ev: r.ev, stake: fill.cost ?? getStake(), combo_ticker: fill.market_ticker || c.live?.market_ticker || null,
      });
      toast.success(`Tracked ${r.name} · ${c.name}`);
      return true;
    } catch (e) {
      setTracked((s) => { const n = new Set(s); n.delete(k); return n; });
      toast.error(errMsg(e));
      return false;
    }
  };

  const kb = useKalshiBet();
  const betProps = (r) => {
    const id = betKey(r.game.code, r.combos[0].legs);
    const c = r.combos[0];
    return { busy: !!kb.placing[id], done: !!kb.placed[id], onBet: () => kb.place({ id, tickers: c.legs.map((l) => l.ticker), price: r.price, ev: r.ev,
      player: r.name, headshot: r.headshot, game: `${r.game.code.slice(-6, -3)} @ ${r.game.code.slice(-3)}`, ladder: c.live?.ladder, fetchedAt: c.live?.fetched_at,
      fair: r.fair, legsDetail: c.legs.map((l) => ({ market: l.market, threshold: l.threshold })),
      books: SGP_BOOKS.filter(([b]) => r.sgp?.[b] != null).map(([b, l]) => [l, r.sgp[b]]).sort((a, b) => b[1] - a[1]), url: kalshiComboUrl(c.live?.market_ticker, c.legs[0].ticker), playerKey: `${r.game.code}|${r.name}`, track: (fill) => onTrack(r, fill) }) };
  };

  const rows = useMemo(() => (data?.players || []).map((p) => {
    const price = kb.overrides[betKey(p.game.code, p.combos[0].legs)] ?? p.combos[0].live.yes_price;
    const hasSgp = Object.keys(p.sgp || {}).length > 0;
    const legs = p.combos[0].legs;
    const td10 = legs.length === 3 && legs[0].market === "Points" && legs[0].threshold === 10 && legs[1].threshold === 10;
    const src = hasSgp ? p.sgp : td10 ? p.books : null;
    const fair = src ? fairFrom(src, settings.singleHold) : null;
    return { ...p, price, fair, avg: src ? marketAvg(src) : null, ev: evPct(fair, price, settings.fees) };
  }).filter((r) => r.ev != null).sort((a, b) => b.ev - a.ev)
    .filter((r, i, arr) => !all || arr.findIndex((x) => x.key === r.key && x.game.code === r.game.code) === i),
  [data, settings.singleHold, settings.fees, all, kb.overrides]);
  const lo = parseOdds(minOdds), hi = parseOdds(maxOdds);
  const ready = !data && !loading;
  const showLoader = loading && !rows.length;
  const shown = rows.filter((r) => {
    if (game && r.game.code !== game) return false;
    if (tracked.has(betKey(r.game.code, r.combos[0].legs))) return false;  // tracked plays leave the board
    if (kb.placedPlayers.has(`${r.game.code}|${r.name}`)) return false;  // so does every combo for a player you just bet
    const a = probToAmerican(settings.fees ? Math.min(r.price + 0.07 * r.price * (1 - r.price), 0.999) : r.price);
    return a != null && (lo == null || a >= lo) && (hi == null || a <= hi);
  });
  const sgpBooks = SGP_BOOKS.filter(([b]) => rows.some((r) => r.sgp?.[b] != null));
  const tdBooks = tdPts === 10 && !ra && !reb && !ast && !live ? BOOKS.filter(([b]) => rows.some((r) => r.books?.[b] != null)) : [];
  const heads = ["Player", "Game", "Kalshi", ...tdBooks.map(([b]) => b.toUpperCase()), ...sgpBooks.map(([, l]) => l), "EV", "Bet"];
  const counts = {};
  (slate || []).forEach((g) => {
    if (data && !loading && (scannedGames === "all" || scannedGames?.includes(g.code))) counts[g.code] = rows.filter((r) => r.game.code === g.code).length;
  });

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 data-testid="scanner-title" className="flex items-center gap-3 font-display text-3xl sm:text-4xl font-bold tracking-tight"><Search className="h-8 w-8 text-white" strokeWidth={2.5} /> Kalshi SGP Scanner</h1>
          <p data-testid="scanner-updated" className="text-sm font-semibold text-white mt-1">
            {data ? `Updated ${new Date(data.updated_at).toLocaleTimeString()} · ${shown.length === rows.length ? rows.length : `${shown.length} of ${rows.length}`} combos across ${data.games} game${data.games === 1 ? "" : "s"}` : loading ? "Pricing combos with Kalshi market makers…" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {data?.players?.length > 0 && (
            <button data-testid="scanner-fill-btn" onClick={fill} disabled={loading || filling}
              title="Pull more sportsbook prices for the plays already on the board"
              className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-slate-600 text-white text-sm font-semibold hover:bg-white/[0.06] disabled:opacity-50 transition-colors">
              <RefreshCw className={`h-3.5 w-3.5 ${filling ? "animate-spin" : ""}`} /> {filling ? "Pulling book odds…" : "Load more book odds"}
            </button>
          )}
          <button data-testid="scanner-refresh-btn" onClick={scan} disabled={loading || filling}
            className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg border bg-white text-slate-950 text-sm font-semibold hover:bg-slate-200 disabled:opacity-50 transition-colors">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh odds
          </button>
        </div>
      </div>

      <div className="flex items-center gap-5 flex-wrap">
      <div data-testid="scanner-mode" className="flex rounded-lg border border-slate-700 bg-[#0E0E0E] p-0.5">
        {[["pregame", "Pregame"], ["live", "Live"]].map(([k, l]) => (
          <button key={k} data-testid={`scanner-mode-${k}`} onClick={() => setLive(k === "live")}
            className={`flex items-center gap-1.5 h-7 px-3 rounded-md text-sm font-semibold transition-colors ${(k === "live") === live ? "bg-white text-slate-950" : "text-slate-400 hover:text-white"}`}>
            {k === "live" && <span className={`h-1.5 w-1.5 rounded-full ${live ? "bg-red-500 animate-pulse" : "bg-red-500/60"}`} />}{l}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 text-sm text-slate-400">
        Filter
        <GamePicker games={slate} value={game} onChange={pickGame} />
        <ComboFilter combos={COMBOS} value={sel} onChange={setSel} minOdds={minOdds} maxOdds={maxOdds} setMinOdds={setMinOdds} setMaxOdds={setMaxOdds} />
      </div>
        {progress && <span data-testid="all-combos-progress" className="text-xs font-mono text-slate-400">Loaded {progress.done}/{progress.total} {progress.unit}…</span>}
      </div>


      {data?.books?.sgp_key_rejected && (
        <div data-testid="sgp-key-warning" className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          OddsBlaze is rejecting your API key (your trial may have ended), so DraftKings / Fanatics / BetMGM / Hard Rock SGP prices can't load.
          Without them only 10+ pts triple-doubles can be priced (from regular FD/DK triple-double odds). Add a new OddsBlaze key to bring the rest back.
        </div>
      )}

      <div className="rounded-xl border border-slate-800 bg-[#181818] overflow-x-auto">
        {ready ? <ScanReady onScan={scan} games={slate?.length} label={game ? `Scan ${game.slice(-6, -3)} @ ${game.slice(-3)}` : null} /> : showLoader ? <ScanLoader progress={progress} /> : (<>
        <div data-testid="scanner-cards" className="md:hidden">
          {shown.map((r) => <MobileCard key={`${r.game.code}-${r.key}`} r={r} format={format} tdPts={tdPts} sgpBooks={sgpBooks} tdBooks={tdBooks}
            tracked={tracked.has(betKey(r.game.code, r.combos[0].legs))} onTrack={onTrack} bet={betProps(r)} />)}
        </div>
        <table data-testid="scanner-board" className="hidden md:table w-full min-w-[1000px]">
          <thead>
            <tr className="text-xs text-slate-400">
              {heads.map((h, i) => (
                <th key={h} className={`py-3 font-semibold ${i ? "px-4 text-right" : "px-4 text-left sticky left-0 z-10 bg-[#181818]"}`}>
                  {HEAD_LOGOS[h] ? (
                    <span className="inline-flex items-center gap-1.5">
                      <img data-testid={`logo-${h.toLowerCase()}`} src={HEAD_LOGOS[h]} alt="" className="h-4 w-4 rounded-[3px]" />{h}
                    </span>
                  ) : h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody key={scanId}>
            {shown.map((r, i) => <Row key={`${r.game.code}-${r.key}`} r={r} i={i} format={format} tdPts={tdPts} sgpBooks={sgpBooks} tdBooks={tdBooks}
              tracked={tracked.has(betKey(r.game.code, r.combos[0].legs))} playerTracked={trackedPlayers[`${r.game.code}|${r.name}`]} onTrack={onTrack} bet={betProps(r)} />)}
          </tbody>
        </table>
        </>)}
        {loading && rows.length > 0 && (
          <div data-testid="scanner-loading-more" className="flex items-center justify-center gap-2 border-t border-slate-800 py-3 text-xs text-slate-400">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Adding more combos as games finish pricing{progress ? ` · ${progress.done}/${progress.total} ${progress.unit}` : ""}…
          </div>
        )}
        {data && !loading && rows.length > 0 && !shown.length && (
          <div data-testid="scanner-odds-empty" className="py-16 text-center text-sm text-slate-500">No combos between those odds. Widen the range or clear it.</div>
        )}
        {data && !loading && !rows.length && (
          <div data-testid="scanner-empty" className="py-16 text-center text-sm text-slate-500">
            {data?.books?.sgp_pending > 0 ? "Sportsbook prices are still coming in. Refresh odds in a minute to see the plays."
              : live ? "No games in progress with live Kalshi combos and live sportsbook SGP prices right now."
              : "No player has both a live Kalshi combo and a FanDuel/DraftKings price right now. Books usually post these on game day."}
          </div>
        )}
      </div>

      <SlateCards games={slate} counts={counts} scanning={scanning} />
    </div>
  );
}
