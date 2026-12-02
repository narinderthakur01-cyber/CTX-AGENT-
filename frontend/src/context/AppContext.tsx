import React, { createContext, useContext, useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError, tokenStore } from "../lib/api";
import type { GuestSessionResponse, User } from "../types/api";

interface AppContextValue {
  user: User | null;
  guest: GuestSessionResponse | null;
  loadingAuth: boolean;
  theme: "light" | "dark";
  reduceMotion: boolean;
  setTheme: (theme: "light" | "dark") => void;
  toggleTheme: () => void;
  setReduceMotion: (val: boolean) => void;
  setAuthenticatedUser: (user: User) => void;
  startGuest: () => Promise<GuestSessionResponse>;
  signOut: () => Promise<void>;
  refreshIdentity: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const qc = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<GuestSessionResponse | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [theme, setThemeState] = useState<"light" | "dark">(
    () => (localStorage.getItem("ctx_theme") as "light" | "dark") || "dark"
  );
  const [reduceMotion, setReduceMotionState] = useState<boolean>(
    () => localStorage.getItem("ctx_reduce_motion") === "true"
  );

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    localStorage.setItem("ctx_theme", theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (reduceMotion) {
      root.classList.add("reduce-motion");
    } else {
      root.classList.remove("reduce-motion");
    }
    localStorage.setItem("ctx_reduce_motion", String(reduceMotion));
  }, [reduceMotion]);

  const setTheme = (next: "light" | "dark") => {
    setThemeState(next);
    if (user) {
      api.updateMe({ preferred_theme: next }).catch(() => {});
    }
  };

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");
  const setReduceMotion = (val: boolean) => setReduceMotionState(val);

  const clearWorkspaceSession = () => {
    sessionStorage.removeItem("ctx_active_ws");
    sessionStorage.removeItem("ctx_active_conv");
    qc.clear();
  };

  const refreshIdentity = async () => {
    setLoadingAuth(true);
    try {
      if (tokenStore.getAccess()) {
        const u = await api.me();
        setUser(u);
        setGuest(null);
      } else if (tokenStore.getGuest()) {
        const g = await api.currentGuestSession();
        setGuest(g);
        setUser(null);
      } else {
        setUser(null);
        setGuest(null);
      }
    } catch (err) {
      // Only clear credentials on 401; preserve valid session on temporary 503/network errors
      if (err instanceof ApiError && err.status === 401) {
        tokenStore.clearAll();
        clearWorkspaceSession();
        setUser(null);
        setGuest(null);
      }
    } finally {
      setLoadingAuth(false);
    }
  };

  useEffect(() => {
    refreshIdentity();
  }, []);

  const setAuthenticatedUser = (u: User) => {
    clearWorkspaceSession();
    setUser(u);
    setGuest(null);
    if (u.preferred_theme === "light" || u.preferred_theme === "dark") {
      setThemeState(u.preferred_theme);
    }
  };

  const startGuest = async () => {
    const g = await api.createGuestSession();
    clearWorkspaceSession();
    if (g.guest_token) {
      tokenStore.setGuest(g.guest_token);
    }
    setUser(null);
    setGuest(g);
    return g;
  };

  const signOut = async () => {
    const refresh = tokenStore.getRefresh();
    if (refresh) {
      await api.logout(refresh).catch(() => {});
    } else if (tokenStore.getGuest()) {
      await api.endGuestSession().catch(() => {});
    }
    tokenStore.clearAll();
    clearWorkspaceSession();
    sessionStorage.removeItem("ctx_draft_q");
    setUser(null);
    setGuest(null);
  };

  return (
    <AppContext.Provider
      value={{
        user,
        guest,
        loadingAuth,
        theme,
        reduceMotion,
        setTheme,
        toggleTheme,
        setReduceMotion,
        setAuthenticatedUser,
        startGuest,
        signOut,
        refreshIdentity,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
