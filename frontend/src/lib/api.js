import axios from "axios";

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
axios.defaults.withCredentials = true;

export const postSession = (session_id) => axios.post(`${API}/auth/session`, { session_id }).then((r) => r.data);
export const getMe = () => axios.get(`${API}/auth/me`).then((r) => r.data);
export const logout = () => axios.post(`${API}/auth/logout`).then((r) => r.data);
export const getKalshiAccount = () => axios.get(`${API}/kalshi/account`).then((r) => r.data);
export const linkKalshi = (body) => axios.post(`${API}/kalshi/link`, body).then((r) => r.data);
export const getKalshiPortfolio = () => axios.get(`${API}/kalshi/portfolio`, { timeout: 60000 }).then((r) => r.data);
export const unlinkKalshi = () => axios.delete(`${API}/kalshi/link`).then((r) => r.data);
export const placeKalshiBet = (body) => axios.post(`${API}/kalshi/bet`, body, { timeout: 58000 }).then((r) => r.data);

export const getStatus = () => axios.get(`${API}/status`).then((r) => r.data);
export const getGames = () => axios.get(`${API}/games`).then((r) => r.data);
export const getScan = (game, books) =>
  axios.get(`${API}/scan`, { params: { game, books: books.join(",") } }).then((r) => r.data);
export const postCombo = (body) => axios.post(`${API}/combo`, body).then((r) => r.data);
export const getPropsGames = (sport = "nba") => axios.get(`${API}/props/games`, { params: { sport } }).then((r) => r.data);
export const getPropsPlayers = (sport = "nba") => axios.get(`${API}/props/players`, { params: { sport } }).then((r) => r.data);
export const getScannerPlayer = (game, player) => axios.get(`${API}/scanner/player`, { params: { game, player } }).then((r) => r.data);
export const getScannerGames = () => axios.get(`${API}/scanner/games`).then((r) => r.data);
export const getScannerBoard = (params) => axios.get(`${API}/scanner/board`, { params }).then((r) => r.data);
export const fillScannerSgp = (body) => axios.post(`${API}/scanner/sgp-fill`, body).then((r) => r.data);
export const getPPSlips = () => axios.get(`${API}/pp-slips`).then((r) => r.data);
export const addPPSlip = (s) => axios.post(`${API}/pp-slips`, s).then((r) => r.data);
export const gradePPSlips = () => axios.post(`${API}/pp-slips/grade`).then((r) => r.data);
export const deletePPSlip = (id) => axios.delete(`${API}/pp-slips/${id}`).then((r) => r.data);
export const getPrizePicksTracker = () => axios.get(`${API}/prizepicks/tracker`).then((r) => r.data);
export const getPrizePicksProps = (stat) => axios.get(`${API}/prizepicks/${stat}`).then((r) => r.data);
export const postSgp = (tickers) => axios.post(`${API}/props/sgp`, { tickers }).then((r) => r.data);
export const getLiveTracker = (params) => axios.get(`${API}/live-tracker`, { params }).then((r) => r.data);
export const gradeBets = () => axios.post(`${API}/bets/grade`).then((r) => r.data);
export const getBets = () => axios.get(`${API}/bets`).then((r) => r.data);
export const getAllBets = () => axios.get(`${API}/bets/all`).then((r) => r.data);
export const getFantasyGames = () => axios.get(`${API}/fantasy/games`).then((r) => r.data);
export const getFantasyBoard = (params) => axios.get(`${API}/fantasy/board`, { params }).then((r) => r.data);
export const getOutliers = (live) => axios.get(`${API}/outliers`, { params: { live: live || undefined } }).then((r) => r.data);
export const getInjuries = () => axios.get(`${API}/injuries`).then((r) => r.data);
export const postInjuryLines = (body) => axios.post(`${API}/injuries/lines`, body).then((r) => r.data);
export const addBet = (bet) => axios.post(`${API}/bets`, bet).then((r) => r.data);
export const setBetStatus = (id, status) => axios.patch(`${API}/bets/${id}`, { status }).then((r) => r.data);
export const deleteBet = (id) => axios.delete(`${API}/bets/${id}`).then((r) => r.data);
export const getScannerGame = (code, td_pts) => axios.get(`${API}/scanner/game/${code}`, { params: { td_pts } }).then((r) => r.data);
export const getTdWatch = () => axios.get(`${API}/tdwatch`).then((r) => r.data);
export const getPropsGame = (code) => axios.get(`${API}/props/game/${code}`).then((r) => r.data);
export const postSlip = (tickers) => axios.post(`${API}/props/slip`, { tickers }).then((r) => r.data);
export const postKalshiQuote = (tickers, target_dollars) => axios.post(`${API}/props/kalshi-quote`, { tickers, target_dollars }).then((r) => r.data);
export const getOrderbook = (ticker) => axios.get(`${API}/props/orderbook/${ticker}`).then((r) => r.data);
export const errMsg = (e) => {
  const d = e?.response?.data?.detail;
  return Array.isArray(d) ? d.map((x) => x.msg || String(x)).join("; ") : typeof d === "string" ? d : e.message;
};
