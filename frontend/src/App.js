import { useEffect, useRef, useState } from "react";
import axios from "axios";
import "@/App.css";
import { Toaster } from "./components/ui/sonner";
import { Sidebar } from "./components/Sidebar";
import DDScanner from "./pages/DDScanner";
import LiveTracker from "./pages/LiveTracker";
import BetTracker from "./pages/BetTracker";
import SharedBets from "./pages/SharedBets";
import Results from "./pages/Results";
import Outliers from "./pages/Outliers";
import Login from "./pages/Login";
import Account from "./pages/Account";
import { AppCtx } from "./lib/appContext";
import { Loader2 } from "lucide-react";
import { getGames, getStatus, getMe, refreshSession, errMsg } from "./lib/api";

const DEFAULTS = { method: "mult", source: "blend", fees: true, minEv: 0, positiveOnly: false, sgpHold: 0, books: null, parlayHold: 15, singleHold: 5 };

const loadSettings = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("ev-settings") || "{}") };
  } catch {
    return DEFAULTS;
  }
};

const PATH_TAB = { "/sean": "sean", "/kalshi": "scanner", "/parlay": "scanner", "/live": "live", "/bets": "bets", "/performance": "results", "/results": "results", "/outliers": "outliers", "/injuries": "scanner", "/account": "account" };
const TAB_PATH = { scanner: "/kalshi", live: "/live", bets: "/bets", results: "/performance", outliers: "/outliers", account: "/account" };
const pathTab = () => PATH_TAB[window.location.pathname.replace(/\/+$/, "")];

const SignInPrompt = ({ onSignIn }) => (
  <div data-testid="signin-prompt" className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-[#181818] p-8 text-center scan-fade-in">
    <h2 className="font-display text-2xl font-bold tracking-tight text-white">Sign in to see your bets</h2>
    <p className="mt-2 text-sm text-slate-400">Your Bets, Performance and the in-game tracker are saved to your account.</p>
    <button data-testid="signin-prompt-btn" onClick={onSignIn} className="mt-6 h-11 px-6 rounded-xl bg-white text-sm font-semibold text-black hover:bg-slate-200 transition-colors">Sign in or create account</button>
  </div>
);

const Splash = () => (
  <div data-testid="auth-loading" className="min-h-screen bg-[#121212] grid place-items-center"><Loader2 className="h-7 w-7 animate-spin text-white" /></div>
);

// Email/password sign-in gate; undefined = checking, null = signed out. Access tokens are refreshed once on a 401.
export default function AuthGate() {
  const [user, setUser] = useState(undefined);
  const done = useRef(false);
  useEffect(() => {
    let refreshing = null;
    const i = axios.interceptors.response.use((r) => r, async (e) => {
      const cfg = e.config || {};
      if (e.response?.status !== 401 || cfg.url?.includes("/api/auth/") || cfg._retried) {
        if (e.response?.status === 401 && cfg._retried) setUser(null);
        return Promise.reject(e);
      }
      try {
        refreshing = refreshing || refreshSession().finally(() => { refreshing = null; });
        await refreshing;
      } catch {
        setUser(null);
        return Promise.reject(e);
      }
      return axios({ ...cfg, _retried: true });
    });
    return () => axios.interceptors.response.eject(i);
  }, []);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    if (window.location.pathname === "/reset-password") { setUser(null); return; }
    getMe().catch(() => refreshSession()).then(setUser).catch(() => setUser(null));
  }, []);
  if (user === undefined) return <Splash />;
  if (!user && window.location.pathname === "/reset-password") return <Login onSignedIn={setUser} />;
  return <App user={user} setUser={setUser} />;
}

function App({ user, setUser }) {
  const [betAmount, setBetAmount] = useState("");
  const [tab, setTabState] = useState(() => pathTab() || "scanner");
  const setTab = (t) => {
    if (window.location.pathname !== TAB_PATH[t]) window.history.pushState({}, "", TAB_PATH[t]);
    setTabState(t);
  };
  const [status, setStatus] = useState(null);
  const [games, setGames] = useState([]);
  const [gamesErr, setGamesErr] = useState(null);
  const [settings, setSettings] = useState(loadSettings);

  useEffect(() => {
    getStatus().then((s) => {
      setStatus(s);
      setSettings((p) => (p.books ? p : { ...p, books: s.default_books }));
    });
    getGames().then(setGames).catch((e) => setGamesErr(errMsg(e)));
  }, []);

  useEffect(() => {
    if (!pathTab()) window.history.replaceState({}, "", "/kalshi");
    const onPop = () => setTabState(pathTab() || "scanner");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => localStorage.setItem("ev-settings", JSON.stringify(settings)), [settings]);

  const update = (patch) => setSettings((p) => ({ ...p, ...patch }));

  return (
    <AppCtx.Provider value={{ user, setUser, betAmount, setBetAmount, goTo: setTab }}>
    <div className="App min-h-screen bg-[#121212]">
      <Sidebar tab={tab} setTab={setTab} kalshiOk={!gamesErr && games.length > 0} signedIn={!!user} />
      <main className="lg:pl-16 min-[1440px]:pl-56 min-h-screen">
        <div className={`max-w-[1320px] ${tab === "scanner" ? "" : "mx-auto"} px-4 sm:px-6 2xl:px-10 py-6 lg:py-8 space-y-5`}>
          {!user && ["live", "bets", "sean", "results"].includes(tab) ? (
            <SignInPrompt onSignIn={() => setTab("account")} />
          ) : tab === "live" ? (
            <LiveTracker />
          ) : tab === "bets" ? (
            <BetTracker />
          ) : tab === "sean" ? (
            <SharedBets />
          ) : tab === "results" ? (
            <Results />
          ) : tab === "outliers" ? (
            <Outliers />
          ) : tab === "account" ? (
            user ? <Account /> : <Login embedded onSignedIn={(u) => { setUser(u); setTab("scanner"); }} />
          ) : (
            <DDScanner settings={settings} />
          )}
        </div>
      </main>
      <Toaster theme="dark" />
    </div>
    </AppCtx.Provider>
  );
}
