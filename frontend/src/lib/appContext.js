import { createContext, useContext } from "react";

export const AppCtx = createContext({ user: null, setUser: () => {}, betAmount: "", setBetAmount: () => {} });
export const useApp = () => useContext(AppCtx);
