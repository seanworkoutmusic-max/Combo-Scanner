# Combo Builder (formerly COMBOS / ODDSKING) – Kalshi NBA prop / combo EV tool

## Original problem
EV software that devigs Kalshi combos for double-doubles and triple-doubles (10+ pts/reb/ast) against the sportsbook average. Later: a player-page and bet-slip UI (like OddsJam) where you add NBA player props and see the Kalshi price in American odds; ESPN player photos.

## User choices
- Wanted real book SGP prices (OpticOdds), but has NO API key, so book odds are typed in by hand.
- Kalshi prices pulled live (public API). Devig method can be switched (mult/add/power/worst). EV % only, no bet sizing.

## Architecture
- Backend FastAPI: kalshi.py (DD/TD loader), kalshi_props.py (all player-prop series plus a background combo-market index), espn.py (roster headshots), optic.py (OpticOdds SGP engine, idle without a key), devig.py.
- Endpoints: /api/props/games, /api/props/game/{code}, /api/props/slip, /api/games, /api/scan, /api/combo, /api/status.
- Frontend: Player Props page (game strip, player list with photos, market accordion, bet slip with Straight/Parlay tabs and manual book odds), DD/TD Scanner tab.

## Implemented (2026-10)
- Live Kalshi prop lines for Points, Rebounds, Assists, Threes, PRA, PR, PA, RA, DD, TD, Steals, Blocks, SB and FTM, shown in American odds or cents.
- Parlay Kalshi price, in this order: a live Kalshi RFQ quote (using the user's Kalshi API key: create the combo market, read market-maker quotes, cancel the RFQ, never accept), then the live exact combo market, then the legs multiplied together. The manual Kalshi odds box was removed.
- American odds only. App renamed ODDSKING.
- Manual book odds produce a devigged average and EV after Kalshi fees.
- ESPN headshots.


## Implemented (2026-10-30)
- TD Scanner (triple-doubles only): live Kalshi RFQ combo for N+ pts (10/15/20) & 10+ reb & 10+ ast, $10 quote size, FanDuel/DraftKings boxes, EV.
- The Odds API (ODDS_API_KEY, free plan): player_triple_double Yes odds for FanDuel/DraftKings auto-fill the boxes at 10+ pts (odds_api.py, 5-min cache per game, events list cached 10 min).
- TD Leaders page: ESPN season averages, TD Score = min(pts, reb, ast), blue heat on the sorted column, ESPN injury tags (OUT/Q).
- Black/white theme, sidebar, team logos, ESPN headshots, Combo Builder branding.

## Backlog
- P1: OpticOdds or another odds feed to autofill book odds, once the user has a key.
- P1: correlation-aware Kalshi combo estimate.
- P2: saved bets and history, alerts for +EV.

## 2026-10-30
- TD Scanner game tabs now come from /api/scanner/games: full NBA schedule (today+tomorrow ET, from Odds API free events list) merged with Kalshi open games. Games without Kalshi props still load FD/DK TD odds. Tabs show day + tip time. Manual refresh only (user choice). Injury tweet scanner: user cancelled.
- TD Scanner: if Kalshi has no exact N+ points line, the TD combo uses the next higher Kalshi points line (e.g. Jokic 20+), labelled "(lowest Kalshi line)" and EV hidden.
- TD Scanner is now ONE board (/api/scanner/board): all Kalshi games, only players with both a live Kalshi TD combo and FD/DK TD odds, sorted by EV (bet Kalshi, fair from devigged books). No game tabs, no TD points select. If no 10+ pts Kalshi line, uses lowest Kalshi points line, flagged amber with approx EV. /api/scanner/games still exists (unused by scanner).
- OddsBlaze (ODDSBLAZE_API_KEY) integrated: backend/oddsblaze.py prices exact-leg SGPs (Over threshold-0.5 alt lines) on DraftKings (FanDuel NBA returns 404 on trial; auto-fills if available). Board has TD points select (10/15/20), columns FD TD, DK TD, DK SGP (FD SGP appears if data), EV uses SGP fair (same hold) else TD odds for exact 10+ combos. Odds API calls limited to 2 concurrent to avoid 429.
- OddsBlaze has NO FanDuel (not in sportsbooks.oddsblaze.com list). SGP-capable books: bally-bet, betmgm, betparx, betrivers, caesars, draftkings, fanatics, hard-rock, novig, prophetx etc. 15+/20+ board shows only DK SGP (no FD/DK TD columns, Odds API not called).
- Fanatics SGP added (oddsblaze BOOKS "fanatics"->"fan", column "Fanatics SGP", /fanatics.png). EV fair = average of all available SGP books.
- Player Props builder: POST /api/props/sgp {tickers} returns OddsBlaze SGP prices (dk, fan) for the slip legs (same game only; markets: pts/reb/ast/3PM/PRA/PR/PA/RA/stl/blk/DD/TD). Frontend auto-fills DraftKings SGP input when slip changes; Kalshi live quote auto-runs as before.
- Live Tracker page (tab "live", lucide Crosshair icon): GET /api/live-tracker (ESPN scoreboard+summary, 15s cache) lists players in games in progress, ranked by stats needed for 10/10/10; auto-refresh 30s. Test hook: ?date=YYYYMMDD&final=1 on frontend URL / include_final=true on API.
- TD Scanner picker adds 2-leg combos: /api/scanner/board?ra=10|8 (Rebounds ra + Assists ra, SGP only, no Odds API).
- Scanner picker also has 10+/15+ pts & 8+ reb & 8+ ast (values p10ra8/p15ra8 -> /api/scanner/board?td_pts=N&ra=8). td_pts now optional; Odds API TD odds only used at pts10+reb/ast10.
- Bet Tracker: "+" button left of each TD Scanner row saves combo (locked Kalshi price, book/SGP prices, EV, stake from localStorage bet-stake default $10) to Mongo "bets" via /api/bets (GET/POST, PATCH /{id} status pending|won|lost|void, DELETE). Bet Tracker page (tab "bets"): stats (count, W-L, pending, profit, ROI, avg EV), manual Won/Lost/Void, delete, stake input. Code: backend/bets.py, frontend/src/pages/BetTracker.js.
- Auto grading: POST /api/bets/grade (run when Bet Tracker opens) grades pending bets whose ESPN game is final (espn.final_box): all legs hit -> won, else lost, player DNP/absent -> void; sets auto_graded=True (manual PATCH resets to False). Supports Points/Rebounds/Assists/3PM/Steals/Blocks/PRA/PR/PA/RA legs.
- TD Scanner Min/Max odds inputs filter loaded rows by Kalshi combo American odds (fee-adjusted when fees on); not persisted.
- Bet Tracker: Result column (manual Won/Lost/Void) removed per user; grading only from ESPN (on open + "Grade from ESPN" button bet-grade-btn). Profit cell shows status label. PATCH endpoint still exists but unused.
- kalshi_auth._private_key accepts bare base64 (DER/PKCS8, e.g. Ed25519 "MC4CAQAw...") keys without PEM headers, in addition to PEM.
- Odds API monthly credits hit 0 on Oct 30 (401 on odds calls) -> FD/DK TD columns empty until renewal; SGP (OddsBlaze) unaffected.
- Live Tracker "Need (RA)" = rebounds + assists still needed to reach 10/10 (points ignored); shows "10/10" when hit.
- Bet Tracker live grading: POST /api/bets/grade uses espn.game_box (in/post games); all legs hit -> won immediately (even mid-game), final miss -> lost, final DNP -> void; stores result_stats; returns live {bet_id: {clock, stats}}. UI shows only live game clock under combo (leg stat chips removed per user). Updates only on page open / Grade from ESPN button.
- Scanner picker adds 4+ reb & 4+ ast (ra ge=3). Board RFQ concurrency raised 2->6 and quoting capped at 45s (asyncio.wait, late cancelled) to stay under 60s proxy limit.
- Hockey Scanner (2026-10-31): /app/backend/nhl.py + GET /api/hockey/board. Kalshi series KXNHLGAME (ML), KXNHLGOAL (1+), KXNHLPTS (2+), KXNHLTOTAL (main = mid closest to 50%). Combo collection KXMVECROSSCATEGORY-R accepts NHL legs. OddsBlaze league=nhl live=false, markets Moneyline/Total Goals/Player Goals(0.5)/Player Points(1.5); abbr ALIAS NAS->NSH, MON->MTL, WAS->WSH; games keyed (ET date, away, home). SGP posts rate-limited (429) -> _price retries, no caching failures, sem 4. Per-row pipeline (SGP then RFQ), 40s budget, rows sorted by goal-market price. Frontend /pages/HockeyScanner.js, sidebar tab hockey (Disc icon). No + track button (user choice).
- Hockey: ESPN NHL headshots (nhl.headshots from team rosters). Caesars added to SGP_BOOKS (czr) but Caesars SGP rejects goal+points same player ("Cannot be combined") so column auto-hides when empty. Books priced in parallel per row with per-book semaphore(3).
- TD Scanner SGP books: dk, fan, mgm (betmgm), hr (hard-rock) via oddsblaze.BOOKS (fd still listed, 404). /props/sgp limited to dk,fan. sgp_prices(timeout) deadline 25s + quote deadline to 50s total. Wide boards (6+/4+ ra) ~50s and partial; refresh fills more.
- Bet Tracker shows today only: GET /api/bets filters game_code prefix = ET date (rolls at 6am ET). 65 Oct-30 bets deleted per user (2026-10-31). Older bets stay in DB but hidden.
- TD Scanner Live mode (2026-11-01): GET /api/scanner/board?live=true -> only ESPN in-progress games (espn.game_box), OddsBlaze live feed (no live param, filter e.live; 20s caches), combos already hit hidden, combos[0].now {clock, Points, Rebounds, Assists}. Frontend Pregame/Live switch (scanner-mode-pregame/live), live-now-{slug} stats line, red clock under game. Manual Refresh only.
- 2026-11-02: App renamed "Edge Scanner" (later "Prop Outliers", 2026-11-02) (sidebar + <title>), Player Props tab label -> "Parlay Builder", Hockey Scanner removed from frontend (HockeyScanner.js deleted, tab/route/api fn removed; backend /api/hockey/board + nhl.py still exist, unused).
- TD Scanner "Market Avg" column (left of EV): straight average of the books EV uses (SGP books; or FD/DK TD odds when no SGP at 10+ pts), implied-prob averaged with hold kept, shown American. testid market-avg-{slug}.
- TD Scanner combo picker is now a "Filter" multi-select dropdown (components/props/ComboFilter.js, testids combo-filter-btn, combo-filter-{key}, combo-filter-apply, combo-filter-all; applies on close). 1 combo = single board; 2+ = sequential multi-board; frontend loads /api/scanner/board per combo sequentially (progress all-combos-progress), keeps each player best-EV combo, legs label combo-label-{slug}. Loads on entering All + Refresh only.
- TD Scanner loads nothing until Refresh is clicked; changing filter/Pregame-Live clears the board (cancels in-flight) and waits for Refresh.
- TD Scanner hides rows already tracked in Bet Tracker (today).
- Shareable /sean page (pages/SharedBets.js): read-only today bets (no stake/profit/delete), stats Plays/Record/Pending/Avg EV, live clocks via gradeBets; App.js picks tab "sean" from pathname, sidebar nav pushes "/" (popstate handled). testids shared-bets-page, shared-bet-row-*, shared-bet-result-*, shared-stat-*.
- Bet Tracker "Share link" button (bet-share-btn) copies {origin}/sean to clipboard with toast (prompt fallback).
- Live Tracker renamed "In-Game Tracker" (sidebar+heading). My Bets column (live-mybets-{slug}) shows today tracked bets matched by normalized player name with leg progress (green when hit) and status; "Only my bets" toggle (live-mine-toggle).
- In-Game Tracker: "Only my bets" toggle replaced by tabs All Players | My Bets (live-tab-all, live-tab-mine with count); My Bets column only shown on My Bets tab.
- TD Leaders tab removed from sidebar/App (TDWatch.js file + /api/td-leaders still exist, unused). In-Game Tracker tabs are text-only.
- TD Scanner: ScanReady (Ready when you are + "Scan combos" button, scanner-scan-btn) before first scan; ScanLoader animated shining card (PROP OUTLIERS / TD SCANNER, rotating step pill, dots, multi-combo progress) while loading with no rows (components/props/ScanStage.js, CSS scan-* in index.css).
- Scanner title "Kalshi SGP Scanner" with emerald Search icon (scanner-title). Filter dropdown now 3 columns: Combos | Odds (min/max, instant, odds-min-input/odds-max-input/odds-clear-btn) | Books (Kalshi only, book-filter-kalshi, checked+disabled); trigger shows odds range.
- Parlay Builder slip: removed refresh quote button + source/market-maker text + Fair/Kalshi verdict boxes; Kalshi row (kalshi.png) added above DraftKings/Fanatics in SGP odds list; single EV box (parlay-ev); Bet on Kalshi button emerald. Scanner filter combos show small NBA logo (/nba.png).
- Parlay Builder: Kalshi logo = user-provided green Kalshi wordmark (/kalshi.png), Fanatics = user Fanatics Sportsbook logo (/fanatics-sb.png, parlay only); Kalshi row same style as other books; Show liquidity removed.
- Rebrand: dolphin logo (/logo.png, also favicon), accent color dolphin #3870df (tailwind colors.dolphin DEFAULT/light/dark/pale) on Scan combos, Bet on Kalshi, checkboxes, page icons, loader card, slip badge; EV/won stays green. Sidebar shows logo only (h-10). Scanner title search icon white.
- Scanner loading card: "PROP OUTLIERS" text replaced by the dolphin jumping in an arc out of animated waves (scan-dolphin, scan-wave CSS).
- 2026-11-02: Navy theme site-wide (tailwind slate palette navy-tinted, bg hexes #071226 page/#0D1B33 cards/#0A1730 inputs/#0F1F3A popovers, CSS vars). Scanner: stat cards (stat-games/books/best/plus-ev) + Tonight's slate cards (slate-game-{code}, slate-status-{code}, slate-scan-{code}) via components/props/ScannerOverview.js; backend /api/scanner/board?game=CODE scans one game. Refresh button renamed "Refresh odds" (outlined blue); Pregame/Live active = dolphin blue. Sidebar "Kalshi" label removed. Deploy blocked by Emergent phishing classifier (deployment c17901c6...) -> user to email support@emergent.sh.
- Scanner hero ScanReady redesigned: dolphin, "Ready to dive in?", "Scan all N games" (scanner-scan-btn, N = slate size), 1-2-3 steps (scanner-step-*), waves. Slate cards moved below board, "Scan this game" buttons removed (status only; all show Scanning… during full scan).
- Scanner empty-board bug: OddsBlaze key 401 (trial ended) -> no SGP -> no EV rows. Added oddsblaze.status key_rejected -> board books.sgp_key_rejected + amber banner sgp-key-warning. New key saved 2026-11-02.
- 2026-11-03: Reverted to black minimalist theme: neutral slate palette, #121212/#181818/#0E0E0E/#141414 bgs, gray CSS vars, emerald accents (dolphin color removed from tailwind), outline basketball logo restored from git a5458cf (logo.png, favicon), loader card back to PROP OUTLIERS text, hero "Ready when you are" without dolphin/waves (steps + Scan all games kept). Refresh odds = white button.
- 2026-11-03: Accents now white/gray (buttons bg-white text-slate-950, white checkboxes, white page icons, Pregame active white); EV/won green & loss red kept. Shiny card loader replaced by Loader2 spinner + rotating status text (scanner-spinner, scanner-loading-step). Top-row green glow removed.

## 2026-06 (fork)
- Verified black/white/gray minimalist theme across Parlay Builder, SGP Scanner (start panel), In-Game Tracker, /sean on new fork. No code changes.
- OddsBlaze Starter plan key saved via secure card. Added sliding-window limiters in oddsblaze.py (29 SGP/min, 290 total/min); SGP price cache 300s pregame / 60s live.
- Renamed site from "Prop Outliers" to "Kalshi Combo Scanner" (browser tab title + logo alt text).
- SGP Scanner is now first in sidebar and the default landing page. Each page has its own URL: /kalshi (scanner, "/" redirects here), /parlay, /live, /bets, /sean. Dotted grid background on scanner/live/bets. Active sidebar item has outline.
- SGP Scanner filters moved from dropdown to a left Filters panel (Market, Combos, Odds range, Min EV 0/3/5/10, Sport, Books, Reset). Combos apply when Scan/Refresh is pressed; odds & Min EV apply instantly. Active filter chips row under title. On mobile panel stacks above results and 1/2/3 steps are hidden.
- Reverted the left Filters panel on SGP Scanner back to the Filter dropdown (user preferred dropdown).
- Fix (SGP pricing under 30/min plan): prices finish in background and are cached; refresh serves last known price (<=30min) while re-pricing; round-robin book order; Kalshi quotes run in parallel with SGP pricing and fall back to last quote; sgp_pending note on scanner. Tested iteration_16 (100%).
- SGP Scanner now uses FanDuel only (SGP via OddsBlaze books={"fd"} + FD triple-double odds) as sole devig source; columns: Kalshi, FanDuel, EV.
- Reverted FanDuel-only devig; SGP Scanner uses FD, DK, Fanatics, BetMGM, Hard Rock again.
- Added "Load more book odds" button on SGP Scanner (POST /api/scanner/sgp-fill): re-prices only plays already on the board, requests jump ahead of background queue (priority limiter). Tested iteration_17; malformed legs now 422.
- Fix "SGP scanner not loading": OddsBlaze limiter serves newest scan first (_gen priority), board total time budget from request start (<50s), Odds API failures cached 5 min (ODDS_API_KEY out of credits -> 401), clearer empty state when prices queued. Tested iteration_18 (100%).
- Added Results page (/results, TrendingUp icon): all tracked bets across all days (GET /api/bets/all), running profit chart, Bets/Record/Profit/ROI/Avg EV, Book filter (EV from that book alone) and Combo filter. Tested iteration_19.
- Results page: removed Book filter (uses all tracked bets, book avg), added Units/Dollars toggle (1u = $10), hid x-axis numbers, removed dotted background on Results. Added 2 user bets (Nov 4): Myles Turner 6+reb/6+ast +9252 $10 (won 9/6), Alperen Sengun 10/10/10 TD +1490 $10 (won 17/12/10).
- Results: multi-select combo filter with checkboxes + NBA logos; green cumulative returns chart (day by day). Kalshi one-click links now open /combos/games/<away>-at-<home>/props.
- Scanner shows a green "Tracked" badge next to a player who already has a tracked bet today (any combo); hover lists the tracked combos.
- Results renamed to Performance (tab, page title, path /performance; /results still works). Chart title removed; dotted square grid background.
- Performance graph now plots a point after every settled bet (sorted by game day, then time tracked); date labels only where a new day starts; tooltip shows player and that bet result.
- Reverted Performance graph to day-by-day. Bet Tracker game cell now one-click links to Kalshi /combos/games/<away>-at-<home>/props.
- Imported 14 bets the user tracked on the live site (Nov 6, $10 each, 13x 6+reb/6+ast + Doncic 8/8) into the preview tracker with real Kalshi tickers & ESPN headshots, created_at set to original times. Total history now 157.
- Added Jared McCain 4+ reb & 4+ ast +1281 $10 (OKC vs MEM, Nov 6).
- Added Outliers page (/outliers, Zap icon): NBA player-prop Overs where Fanatics pays more than DK/FD/BetMGM/Hard Rock for the same line (GET /api/outliers, backend/outliers.py, 2-min cache per book). Game strip, game/market/min-books filters, Pays more %, Open for. Tested iteration_20 (100%).
- Outliers tab moved to bottom of sidebar; Fanatics price uses red-F icon (public/fanatics-f.png cropped from fanatics-sb.png).
- Outliers: clicking a row opens odds breakdown popup (game, Over line market, player, Fanatics + every other book price with % vs Fanatics, What moved: opened snapshot). Backend rows now include prices[] and opened{at,next_best,next_book}.
- SGP Scanner: clicking the Kalshi price opens a dropdown of all market-maker RFQ quotes for that combo (odds, price, contracts, cost; best first) plus resting order book ask if any (components/props/ComboBook.js).
- Removed the Kalshi combo quotes dropdown from the scanner (user did not like the look).
- Added Injuries page (/injuries, HeartPulse icon, below In-Game Tracker): tonight NBA injuries from ESPN grouped by game, status pill, injury, est. return, next up on ESPN depth chart with Starts / If out / More minutes tag; row expands depth chart cards; position tabs, status filter, search (GET /api/injuries, backend/injuries.py, 10-min cache). Tested iteration_21.
- Injuries page: key starters only (depth-1 on ESPN chart or >=24 season mpg); stars ESPN moved down the chart are treated as the starter (shown first, next up = top healthy player at the position).

## 2026-06 Injuries lineup + front-run combos
- Injuries rows expand to projected starting 5 (headshots, NEW STARTER, est. usage bump from injured starter usage share, Kalshi 6+reb & 6+ast price in American odds)
- "Kalshi combos to front-run" panel: POST /api/injuries/lines scans 6+reb & 6+ast Kalshi combos for the starters vs devigged OddsBlaze SGP avg; odds shown as American; Rescan lines button
- Backlog: mobile horizontal scroll inside expanded panel; React hook deps cleanup

## 2026-11 Accounts + in-app Kalshi betting
- Emergent Google Sign-In gates whole site (auth.py; api_router depends on current_user). Login.js, Account.js, AuthGate in App.js
- Per-account bets (bets.user_id); first Google sign-in claims legacy bets (db.meta legacy_bets)
- Per-account Kalshi key linking (kalshi_link.py, Fernet KALSHI_LINK_SECRET), balance check
- One-tap Bet places combo via RFQ accept with users key (kalshi_auth.place_combo_bet); blocks if price worse (price_changed); bet amount input in header; open-on-Kalshi icon kept; no auto-track
- SGP scanner per-game streaming load, mobile cards, pts+reb filters, gold scan buttons
- Backlog: verify a real fill end-to-end; Parlay Builder in-app bet; /sean shared page now per-account

## 2026-11 Email/password accounts
- Replaced Google sign-in with email+password JWT (auth.py), forgot/reset via Emergent managed Resend (email_send.py, EMAIL_FROM_NAME "Combo Edge Scanner")
- Older no-password accounts claim via emailed set-password link
- Removed dotted background; Parlay Builder removed; Outliers -> Market Outliers; Bet Tracker -> Your Bets
- PENDING: EMERGENT_EMAIL_KEY not provisioned yet -> reset/claim emails return 503

## 2026-11 Guest browsing + Resend BYOK
- Site browsable without account; bets/performance/live/Kalshi trading need sign-in (SignInPrompt, Sign in nav)
- Reset emails switched to user-owned Resend (RESEND_API_KEY, SENDER_EMAIL) - PENDING keys (user skipped); reset tokens stored as sha256

## 2026-11 Back to Google sign-in (optional)
- Reverted email/password; Emergent Google auth only for Kalshi link + in-app betting; guests use all tools; bet tracker shared again (no user_id filter)

## 2026-06 Update
- In-Game Tracker: replaced "Need (RA)" with color-coded "% Done" column (total stats done ÷ total needed, legs capped; uses tracked bet legs or default 10 reb + 10 ast; red→green; sorted by %).
- OddsBlaze SGP pacing now account-wide across server copies (Mongo `rate_slots` slot, 24/min); Parlay Builder slip requests get priority over scanner; 429s logged + last price served; Parlay Builder re-polls book odds every 20s.
- Slip pricing lane: separate shared 6/min burstable OddsBlaze budget for Parlay Builder (scanner 16/min); book prop lists fetched in parallel + pre-warmed when a game opens; slip priced once per change (one follow-up only if still pending). ~3s per slip.
- SGP Scanner: game picker beside Filter (scan & show one game or all); Bet size + Slippage moved into Filter pop-up "Bot Settings" section.
- FGA Props page (/fga): PrizePicks Field Goals Attempted lines (SportsGameOdds, key SPORTSGAMEODDS_API_KEY) vs Fanatics odds, devig + edge vs 54.25% PP break-even, PrizePicks deeplinks. Backend sgo.py, GET /api/prizepicks/fga (2-min cache).
- FGA model fallback: proj PTS = avg of per-book no-vig points medians (SGO, all non-DFS books); proj FGA = projPts*(1-FT share)/season pts-per-shot ((2FGM+3PM)/FGA, ESPN season totals); normal sd=max(1.5,1.25*sqrt(FGA)); whole lines treat push. Edge vs 54.25% shown with MODEL tag when no Fanatics same-line odds.
- FGA page: PrizePicks logo (frontend/public/prizepicks.png, outer white removed) in sidebar tab, title and PrizePicks column header; Fanatics line/Over/Under columns removed (Fanatics still used for edge when posted).
- FGA page PrizePicks slip: hover + on rows adds best side (one pick per player), slip panel with per-leg chance, Power/Flex break-even + EV (payout tables in PPSlip.js), all-hit %, "Open in PrizePicks" deeplink (projections=id-o|u-line,...), persisted in localStorage pp-slip.
- Shot Props (renamed from FGA Props, /fga): tabs FGA/3PA/2PA/FGM via GET /api/prizepicks/{stat}. Proj 3PM = avg of per-book no-vig Poisson means (threePointersMade); fallback season 3PM/g. 3PA=p3m/3P%; FGM=(projPts-FTM/g-p3m)/2; 2PA=(FGM-p3m)/2P%; FGA unchanged. Slip picks carry stat label.
- Page renamed "Optimizer" (sidebar + title). FTM/g = season FTA/g x FT%, shown as FTM/G column; FGM=(pts-FTM-3PM)/2; FGA now (pts-FTM)/pts-per-shot.
- Optimizer: All/Overs/Unders toggle (localStorage pp-side) forces the side used for Fair/Edge/+ pick.
- Kalshi page (/portfolio, sidebar "Kalshi"): GET /api/kalshi/portfolio (user linked creds) -> balance, portfolio value, all KXMVE combo settlements + open combo positions (paginated), legs from /markets mve_selected_legs, P/L = revenue - cost - fees, record W-L-partial, ROI, 7D/30D/All running P/L chart, filterable history. 60s cache per key.
- Removed Your Bets and Performance pages from sidebar + routes (/bets,/live,/performance,/results now open SGP Scanner). Page files YourBets.js/Results.js remain unused. Security audit (Nov 30) FAIL: SEC-001 CSRF on /api/kalshi/bet (SameSite=None cookie), SEC-002 /api/bets no auth, SEC-003 CORS * with credentials, SEC-004 public key-consuming endpoints - NOT YET FIXED.
- SGP Scanner now devigs to DraftKings only (server.py SCANNER_BOOKS={"dk"}; 1 OddsBlaze call per combo). Limiter: scanner 20/min, slip lane 4/min burst 5. Empty FD/DK regular-TD columns hidden. Note: DK returns 422 "Cannot be combined" for some combos -> those get no price.
- Scan all games fix (Nov 30): board keeps combos not yet priced; frontend auto-fills via sgp-fill until none pending and runs a 2nd pass to catch missed Kalshi quotes; merges rows by game|player|tickers. DK 404/422 cached as refused 10 min. Odds API log strips apiKey. Tested iteration_28: 39 rows across all 7 games in ~157s.
- Optimizer Tracker (Nov 30): pp_tracker.py auto-locks every play with best-side edge >=10% (first sighting, Mongo pp_tracked unique key event_id|oddID) via 10-min loop + board requests; grades from ESPN box (won/lost/push/void; unmatched void after 24h); GET /api/prizepicks/tracker; UI "Tracker" tab on /fga with record, hit rate vs 54.25%, by stat/side, picks table. Tested iteration_29.
- Bestbook API (BESTBOOK_API_KEY, backend/bestbook.py): Fanatics one-way Field Goals Made (player_field_goals/full) lines; Optimizer FGM tab uses them when line == PP line (fair = implied/1.07 one-way, devig if two-way), else model. 5-min cache. Bestbook has no FGA/3PA/2PA.
- Parlay Builder (Nov 30): NBA/NFL switch, NFL props (KXNFL* series) + game lines (Moneyline/Spread/Game Total, both sports) as "Game lines" pseudo-player; OddsBlaze league param + game markets + leg_prices; /props/sgp returns legs fair; ComboBreakdown card (per-leg fair, legs multiplied, books parlay fair, correlation boost, EV both ways). Stale sport responses ignored; game-line legs one per market. Tested iteration_30/31.
- Performance page (sidebar "Performance" = /portfolio Kalshi account): "Performance by combo" sortable table by combo type (kalshi_auth.combo_type), clicking filters cards/chart/history. Tested iteration_31.
- SGP Scanner loading: white line traces around the scan box (SVG rect .scan-trace, index.css keyframes).
- Slip Generator (/slips, own sidebar tab): 3-pick PrizePicks Power slips from Optimizer picks; filters min edge, side (mixed/overs/unders), stat types, no repeat players (player used in only one slip across all slips); ranked by EV (win x 6 - 1); Open in PrizePicks link. Tested iteration_32.
- Parlay Builder: no game lines, books DK + Fanatics only; NFL headshots via espn.nfl_headshots; NBA/NFL league logos.
- Bet Tracker tab restored (/bets, /live); Performance moved into Account page.
- Slip Generator: slip type dropdown (2-6 Power, 3-6 Flex, break-even % shown), all markets auto, quick-bet link icon per slip + "Bet on PrizePicks" in expanded card.
- PrizePicks slip tracking (backend/pp_slips.py, /api/pp-slips, auth required, per user): opening a slip counts as bet, fixed $20 stake, picks removed from generator, rows mixed into Bet Tracker Today's bets, graded from ESPN box scores (void legs shrink slip). Tested iteration_33.

## 2026-12-03
- Fantasy Score tab (/fantasy, Trophy icon, pages/FantasyScore.js): NFL PrizePicks standard "Fantasy Score" lines (public api.prizepicks.com/projections, league_id=9, 2-min cache) vs projection from The Odds API americanfootball_nfl props (receptions, rec/rush/pass yds, pass TDs, INTs, anytime TD; regions=us, ~7 credits/game, 20-min cache). Per book: devig O/U, convert to mean (Poisson for counts, lognormal for rec/rush yds, normal for pass yds, -ln(1-p) for anytime TD), average books, score with PrizePicks NFL scoring. Endpoints GET /api/fantasy/games (free), GET /api/fantasy/board?events=ids&refresh=. Code backend/nfl_fantasy.py, tests backend/tests/test_nfl_fantasy.py. Scan is manual (credits).
