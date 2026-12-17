"use client";

import { useQuery } from "@tanstack/react-query";

import type { ShareSnapshot } from "@/lib/catalog/snapshot";
import { getBackend } from "@/lib/data";

/**
 * The page's snapshot. With Supabase the server already loaded it (`initial`);
 * in local development mode it lives in this browser, so it is read here.
 * `undefined` = still loading, `null` = nothing is live at this address.
 */
export function usePublicSnapshot(site: string, initial: ShareSnapshot | null | undefined): ShareSnapshot | null | undefined {
  const local = useQuery({
    queryKey: ["public-snapshot", site],
    queryFn: () => getBackend().publish.getSnapshotBySlug(site),
    enabled: initial === undefined,
    staleTime: 0,
    gcTime: 0,
  });
  if (initial !== undefined) return initial;
  if (local.isPending) return undefined;
  return local.data ?? null;
}
