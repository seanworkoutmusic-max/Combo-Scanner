import { useEffect, useRef, useState } from "react";
import axios from "axios";
import "@/App.css";
import { Toaster } from "./components/ui/sonner";
import { Sidebar } from "./components/Sidebar";
import DDScanner from "./pages/DDScanner";
import SharedBets from "./pages/SharedBets";
import Login from "./pages/Login";
import Props from "./pages/Props";
import Account from "./pages/Account";
import YourBets from "./pages/YourBets";
import SlipGenerator from "./pages/SlipGenerator";
import PrizePicksFga from "./pages/PrizePicksFga";
import FantasyScore from "./pages/FantasyScore";
import { AppCtx } from "./lib/appContext";
import { Loader2 } from "lucide-react";
import { getGames, getStatus, getMe, postSession, errMsg } from "./lib/api";

const DEFAULTS = { method: "mult", source: "blend", fees: true, minEv: 0, positiveOnly: false, sgpHold: 0, books: null, parlayHold: 15, singleHold: 5 };

const loadSettings = () => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem("ev-settings") || "{}") };
  } catch {
    return DEFAULTS;
  }
};

const PATH_TAB = { "/sean": "sean", "/kalshi": "scanner", "/parlay": "props", "/live": "live", "/bets": "bets", "/performance": "scanner", "/results": "scanner", "/outliers": "scanner", "/injuries": "scanner", "/account": "account", "/fga": "fga", "/slips": "slips", "/fantasy": "fantasy", "/portfolio": "account" };
const TAB_PATH = { scanner: "/kalshi", props: "/parlay", live: "/live", bets: "/bets", account: "/account", fga: "/fga", slips: "/slips", fantasy: "/fantasy" };
const pathTab = () => PATH_TAB[window.location.pathname.replace(/\/+$/, "")];

const Splash = () => (
  <div data-testid="auth-loading" className="min-h-screen bg-[#121212] grid place-items-center"><Loader2 className="h-7 w-7 animate-spin text-white" /></div>
);

// Optional Google sign-in (Emergent Auth); only needed to place Kalshi bets. undefined = checking, null = guest.
export default function AuthGate() {
  const [user, setUser] = useState(undefined);
  const done = useRef(false);
  useEffect(() => {
    const i = axios.interceptors.response.use((r) => r, (e) => {
      if (e.response?.status === 401 && !e.config?.url?.includes("/api/auth/")) setUser(null);
      return Promise.reject(e);
    });
    return () => axios.interceptors.response.eject(i);
  }, []);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const sid = new URLSearchParams(window.location.hash.slice(1)).get("session_id");
    if (sid) {
      window.history.replaceState({}, "", window.location.pathname);
      postSession(sid).then(setUser).catch(() => setUser(null));
    } else {
      getMe().then(setUser).catch(() => setUser(null));
    }
  }, []);
  if (user === undefined) return <Splash />;
  return <App user={user} setUser={setUser} />;
}

function App({ user, setUser }) {
  const [betAmount, setBetAmount] = useState(() => localStorage.getItem("betAmount") || "");
  const [slippage, setSlippage] = useState(() => localStorage.getItem("slippage") || "0");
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
    <AppCtx.Provider value={{ user, setUser, betAmount, setBetAmount, slippage, setSlippage, goTo: setTab }}>
    <div className="App min-h-screen bg-[#121212]">
      <Sidebar tab={tab} setTab={setTab} kalshiOk={!gamesErr && games.length > 0} signedIn={!!user} />
      <main className="lg:pl-16 min-[1440px]:pl-56 min-h-screen">
        <div className={`max-w-[1320px] ${tab === "scanner" ? "" : "mx-auto"} px-4 sm:px-6 2xl:px-10 py-6 lg:py-8 space-y-5`}>
          {tab === "props" ? (
            <Props settings={settings} update={update} status={status} />
          ) : tab === "sean" ? (
            <SharedBets />
          ) : tab === "live" || tab === "bets" ? (
            <YourBets initial={tab === "live" ? "live" : "bets"} />
          ) : tab === "slips" ? (
            <SlipGenerator />
          ) : tab === "fantasy" ? (
            <FantasyScore />
          ) : tab === "fga" ? (
            <PrizePicksFga />
          ) : tab === "account" ? (
            user ? <Account /> : <Login embedded />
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
