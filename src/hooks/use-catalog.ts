"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import type { CatalogConfig } from "@/lib/catalog/schema";
import { getBackend } from "@/lib/data";
import { publishProject, type PublishStep } from "@/lib/publish/publish";
import { productKeys } from "./use-products";

export const shareKeys = {
  config: (projectId: string) => ["catalog-config", projectId] as const,
  site: (projectId: string) => ["published-site", projectId] as const,
};

/** A project's sharing settings (null until first saved). */
export function useShareConfig(projectId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: shareKeys.config(projectId),
    queryFn: () => getBackend().catalog.getConfig(projectId),
    enabled: status === "authenticated",
    refetchOnWindowFocus: false,
  });
}

export function useSaveShareConfig(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (config: CatalogConfig) => getBackend().catalog.saveConfig(projectId, config),
    onSuccess: (_, config) => queryClient.setQueryData(shareKeys.config(projectId), config),
  });
}

export function usePublishedSite(projectId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: shareKeys.site(projectId),
    queryFn: () => getBackend().publish.getSite(projectId),
    enabled: status === "authenticated",
  });
}

export function usePublish(projectId: string) {
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: shareKeys.site(projectId) }),
      queryClient.invalidateQueries({ queryKey: shareKeys.config(projectId) }),
      queryClient.invalidateQueries({ queryKey: ["live-snapshot"] }),
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
      // Publishing may have built AR models, which changes the product list.
      queryClient.invalidateQueries({ queryKey: productKeys.list(projectId) }),
    ]);

  return {
    publish: useMutation({
      mutationFn: ({ onStep }: { onStep?: (step: PublishStep) => void } = {}) =>
        publishProject({ backend: getBackend(), projectId, onStep }),
      onSuccess: refresh,
    }),
    unpublish: useMutation({
      mutationFn: () => getBackend().publish.unpublish(projectId),
      onSuccess: refresh,
    }),
  };
}

/** What is live right now for a collection (exactly what visitors see). */
export function useLiveSnapshot(address: { brand: string; collection: string } | null) {
  return useQuery({
    queryKey: ["live-snapshot", address?.brand, address?.collection] as const,
    queryFn: () => getBackend().publish.getBrandCollection(address!.brand, address!.collection),
    enabled: address !== null,
  });
}

/** A brand and its live collections, as its public page shows them. */
export function useLiveBrandSite(brandSlug: string | null) {
  return useQuery({
    queryKey: ["live-snapshot", "brand", brandSlug] as const,
    queryFn: () => getBackend().publish.getBrandSite(brandSlug!),
    enabled: brandSlug !== null,
  });
}
