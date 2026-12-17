"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { getBackend, type AuthService } from "@/lib/data";
import type { AppUser } from "@/types/domain";

export type AuthStatus = "loading" | "authenticated" | "unauthenticated";

interface AuthContextValue {
  user: AppUser | null;
  status: AuthStatus;
  /** Backend auth operations (sign in/up/out, password, profile). */
  auth: AuthService;
  backendKind: "supabase" | "local";
  /** Re-reads the account (role, status), e.g. after the profile changed. */
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const backend = getBackend();
  const [user, setUser] = useState<AppUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");
  const previousUserId = useRef<string | null>(null);

  const apply = useCallback(
    (next: AppUser | null) => {
      // Never let one account see another's cached data.
      if (previousUserId.current !== (next?.id ?? null)) {
        queryClient.clear();
        previousUserId.current = next?.id ?? null;
      }
      setUser(next);
      setStatus(next ? "authenticated" : "unauthenticated");
    },
    [queryClient],
  );

  const refreshUser = useCallback(async () => {
    try {
      apply(await backend.auth.getCurrentUser());
    } catch {
      // Keep the current state; the next auth event or focus retries.
    }
  }, [backend, apply]);

  useEffect(() => {
    let active = true;
    const guarded = (next: AppUser | null) => active && apply(next);

    backend.auth.getCurrentUser().then(guarded, () => guarded(null));
    const unsubscribe = backend.auth.onAuthChange(guarded);

    // An admin may suspend the account or change its role while the app is
    // open: re-check whenever the tab comes back into view.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshUser();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [backend, apply, refreshUser]);

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, auth: backend.auth, backendKind: backend.kind, refreshUser }),
    [user, status, backend, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within <AuthProvider>");
  return context;
}
