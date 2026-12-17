"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { useAuth } from "@/components/providers/auth-provider";
import { ROUTES } from "@/lib/constants";

/** Sends already-signed-in users away from sign-in/sign-up pages (covers local mode). */
export function GuestGuard({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (status === "authenticated") router.replace(ROUTES.overview);
  }, [status, router]);

  return <>{children}</>;
}
