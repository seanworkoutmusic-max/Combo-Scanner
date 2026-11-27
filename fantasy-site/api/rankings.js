// GET /api/rankings -> this week's NFL fantasy projections built from sportsbook player props.
// Needs the ODDSBLAZE_API_KEY environment variable (set it in the Vercel project settings).
import { bookProjection, combine, normName } from "../lib/projections.js";

export const config = { maxDuration: 60 };

const ODDS = "https://odds.oddsblaze.com/";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/football/nfl";
const BOOKS = { draftkings: "DraftKings", fanduel: "FanDuel", betmgm: "BetMGM", caesars: "Caesars", fanatics: "Fanatics", "hard-rock": "Hard Rock" };
const POS = { QB: "QB", RB: "RB", FB: "RB", WR: "WR", TE: "TE", PK: "K", K: "K" };

let espnCache = { t: 0, players: {} };

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r.json();
}

async function bookOdds(book, key) {
  const r = await fetch(`${ODDS}?${new URLSearchParams({ key, sportsbook: book, league: "nfl", live: "false" })}`);
  if (r.status === 401 || r.status === 403) return { rejected: true, odds: [] };
  if (!r.ok) return { odds: [] };
  const odds = [];
  for (const e of (await r.json()).events || []) {
    const ev = { away: e.teams?.away?.abbreviation, home: e.teams?.home?.abbreviation, date: e.date };
    for (const o of e.odds || []) odds.push({ o, ev });
  }
  return { odds };
}

async function espnPlayers() {
  if (Object.keys(espnCache.players).length && Date.now() - espnCache.t < 6 * 3600e3) return espnCache.players;
  const teams = (await getJson(`${ESPN}/teams`)).sports[0].leagues[0].teams;
  const players = {};
  await Promise.all(teams.map(async ({ team }) => {
    try {
      for (const g of (await getJson(`${ESPN}/teams/${team.id}/roster`)).athletes || []) {
        for (const a of g.items || []) {
          const pos = POS[a.position?.abbreviation];
          if (pos) players[normName(a.fullName)] = { pos, team: team.abbreviation, headshot: a.headshot?.href || null };
        }
      }
    } catch { /* one roster failing shouldn't sink the page */ }
  }));
  espnCache = { t: Date.now(), players };
  return players;
}

export default async function handler(req, res) {
  const key = process.env.ODDSBLAZE_API_KEY;
  if (!key) return res.status(200).json({ configured: false, players: [], books: [], week: null, updated_at: null });
  const [books, espn, board] = await Promise.all([
    Promise.all(Object.keys(BOOKS).map((b) => bookOdds(b, key).catch(() => ({ odds: [] })))),
    espnPlayers().catch(() => ({})),
    getJson(`${ESPN}/scoreboard`).catch(() => ({})),
  ]);
  const perBook = {};
  Object.values(BOOKS).forEach((label, i) => { if (books[i].odds.length) perBook[label] = bookProjection(books[i].odds); });
  // Cached at Vercel's edge for 10 minutes so the odds feed is called at most ~6 times an hour per book.
  res.setHeader("Cache-Control", "s-maxage=600, stale-while-revalidate=1800");
  res.status(200).json({
    configured: true, key_rejected: books.every((b) => b.rejected), players: combine(perBook, espn),
    books: Object.keys(perBook).sort(), week: board.week?.number ?? null, updated_at: new Date().toISOString(),
  });
}
