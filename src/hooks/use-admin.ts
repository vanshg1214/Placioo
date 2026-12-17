"use client";

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { getBackend } from "@/lib/data";
import type { AccountQuery, EventQuery, SiteQuery } from "@/types/admin";
import type { AccountRole, AccountStatus } from "@/types/domain";

const root = ["admin"] as const;
const keys = {
  overview: [...root, "overview"] as const,
  accounts: (query: AccountQuery) => [...root, "accounts", query] as const,
  account: (id: string) => [...root, "account", id] as const,
  events: (query: EventQuery) => [...root, "events", query] as const,
  sites: (query: SiteQuery) => [...root, "sites", query] as const,
  actions: (userId?: string) => [...root, "actions", userId ?? "all"] as const,
};

const repo = () => getBackend().admin;

/** True for an active admin. The database enforces this independently. */
export function useIsAdmin(): boolean {
  const { user } = useAuth();
  return user?.role === "admin" && user.status === "active";
}

function useAdminEnabled() {
  const { status } = useAuth();
  return useIsAdmin() && status === "authenticated";
}

export function useAdminOverview() {
  const enabled = useAdminEnabled();
  return useQuery({ queryKey: keys.overview, queryFn: () => repo().overview(), enabled });
}

export function useAdminAccounts(query: AccountQuery) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: keys.accounts(query),
    queryFn: () => repo().listAccounts(query),
    enabled,
    // Keep the table on screen while the next page or search loads.
    placeholderData: keepPreviousData,
  });
}

export function useAdminAccount(userId: string) {
  const enabled = useAdminEnabled();
  return useQuery({ queryKey: keys.account(userId), queryFn: () => repo().getAccount(userId), enabled });
}

export function useAdminEvents(query: Omit<EventQuery, "before">) {
  const enabled = useAdminEnabled();
  return useInfiniteQuery({
    queryKey: keys.events(query),
    queryFn: ({ pageParam }) => repo().listEvents({ ...query, before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled,
  });
}

export function useAdminSites(query: SiteQuery) {
  const enabled = useAdminEnabled();
  return useQuery({
    queryKey: keys.sites(query),
    queryFn: () => repo().listSites(query),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useAdminActions(userId?: string) {
  const enabled = useAdminEnabled();
  return useInfiniteQuery({
    queryKey: keys.actions(userId),
    queryFn: ({ pageParam }) => repo().listActions({ userId, before: pageParam }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    enabled,
  });
}

/** Any admin action can change counts, lists and logs: refresh everything admin. */
function useInvalidateAdmin() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: root });
}

export function useSetAccountStatus() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    mutationFn: ({ userId, status, reason }: { userId: string; status: AccountStatus; reason?: string }) =>
      repo().setAccountStatus(userId, status, reason),
    onSuccess: invalidate,
  });
}

export function useSetAccountRole() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: AccountRole }) => repo().setAccountRole(userId, role),
    onSuccess: invalidate,
  });
}

export function useTakeDownSite() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    mutationFn: ({ siteId, reason }: { siteId: string; reason: string }) => repo().takeDownSite(siteId, reason),
    onSuccess: invalidate,
  });
}

export function useRestoreSite() {
  const invalidate = useInvalidateAdmin();
  return useMutation({
    mutationFn: (siteId: string) => repo().restoreSite(siteId),
    onSuccess: invalidate,
  });
}
