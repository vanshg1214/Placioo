"use client";

import { useQuery } from "@tanstack/react-query";

/**
 * Data for a public page. With Supabase the server already loaded it (`initial`);
 * in local development mode it lives in this browser, so `load` reads it here.
 * `undefined` = still loading, `null` = nothing is live at this address.
 */
export function usePublicData<T>(key: readonly unknown[], initial: T | null | undefined, load: () => Promise<T | null>): T | null | undefined {
  const local = useQuery({
    queryKey: ["public", ...key],
    queryFn: load,
    enabled: initial === undefined,
    staleTime: 0,
    gcTime: 0,
  });
  if (initial !== undefined) return initial;
  if (local.isPending) return undefined;
  return local.data ?? null;
}
