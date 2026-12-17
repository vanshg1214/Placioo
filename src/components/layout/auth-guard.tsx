"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { ROUTES } from "@/lib/constants";
import { PageSkeleton } from "./page-skeleton";
import { SuspendedScreen } from "./suspended-screen";

/**
 * Client-side route guard. In Supabase mode `proxy.ts` already redirects
 * signed-out visitors on the server; this guard covers local mode and
 * session expiry while the app is open.
 */
export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace(`${ROUTES.login}?next=${encodeURIComponent(pathname)}`);
    }
  }, [status, router, pathname]);

  if (status !== "authenticated") return <PageSkeleton />;
  if (user?.status === "suspended") return <SuspendedScreen />;

  return <>{children}</>;
}
