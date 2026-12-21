"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { periodStart } from "@/lib/analytics/events";
import type { DomainCheck } from "@/lib/domains";
import { getBackend } from "@/lib/data";
import type { BrandSiteConfig } from "@/lib/brand-site/schema";
import type { CreateBrandInput, UpdateBrandInput } from "@/lib/schemas/brand";

export const brandKeys = {
  all: ["brands"] as const,
  brand: (id: string) => ["brands", id] as const,
};

export function useBrands() {
  const { status } = useAuth();
  return useQuery({
    queryKey: brandKeys.all,
    queryFn: () => getBackend().brands.list(),
    enabled: status === "authenticated",
  });
}

export function useBrand(id: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: brandKeys.brand(id),
    queryFn: () => getBackend().brands.get(id),
    enabled: status === "authenticated" && id !== "",
  });
}

export function useBrandSlugCheck(slug: string, brandId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ["brand-slug-check", brandId ?? "new", slug] as const,
    queryFn: () => getBackend().brands.checkSlug(slug, brandId),
    enabled,
    staleTime: 10_000,
  });
}

function useInvalidateBrands() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: brandKeys.all }),
      // Brand name and address appear on live pages and in every link.
      queryClient.invalidateQueries({ queryKey: ["live-snapshot"] }),
    ]);
}

export function useCreateBrand() {
  const invalidate = useInvalidateBrands();
  return useMutation({
    mutationFn: (input: CreateBrandInput) => getBackend().brands.create(input),
    onSuccess: invalidate,
  });
}

export function useUpdateBrand() {
  const invalidate = useInvalidateBrands();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBrandInput }) => getBackend().brands.update(id, input),
    onSuccess: invalidate,
  });
}

/** Saves the brand's website settings; the website shows them straight away. */
export function useSaveBrandSite() {
  const invalidate = useInvalidateBrands();
  return useMutation({
    mutationFn: ({ id, site }: { id: string; site: BrandSiteConfig }) => getBackend().brands.saveSite(id, site),
    onSuccess: invalidate,
  });
}

/** Creates, replaces or removes the brand's client delivery page link. */
export function useBrandKitLink() {
  const invalidate = useInvalidateBrands();
  return useMutation({
    mutationFn: ({ id, action }: { id: string; action: "create" | "replace" | "remove" }) => getBackend().brands.setKitLink(id, action),
    onSuccess: invalidate,
  });
}

export function useBrandDomain() {
  const invalidate = useInvalidateBrands();
  return useMutation({
    mutationFn: ({ id, domain }: { id: string; domain: string | null }) => getBackend().brands.setDomain(id, domain),
    onSuccess: invalidate,
  });
}

/** Whether a custom domain reaches the app yet (DNS, hosting, HTTPS). */
export function useDomainCheck(domain: string | null) {
  return useQuery({
    queryKey: ["domain-check", domain] as const,
    queryFn: async (): Promise<DomainCheck> => {
      const response = await fetch(`/api/domains/check?domain=${encodeURIComponent(domain!)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Couldn't check the domain. Try again in a moment.");
      return (await response.json()) as DomainCheck;
    },
    enabled: domain !== null,
    staleTime: 30_000,
    // Keep checking while it isn't connected yet: DNS changes take minutes to arrive.
    refetchInterval: (query) => (query.state.data?.status === "connected" ? false : 60_000),
  });
}

/**
 * Deletes a brand with everything in it: each collection is deleted first (its
 * links stop working and its files are removed), then the brand itself.
 */
export function useDeleteBrand() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const backend = getBackend();
      const collections = (await backend.projects.list()).filter((project) => project.brandId === id);
      for (const collection of collections) {
        await backend.projects.remove(collection.id);
      }
      await backend.brands.remove(id);
    },
    onSuccess: (_result, id) => {
      queryClient.removeQueries({ queryKey: brandKeys.brand(id), exact: true });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: brandKeys.all, exact: true }),
        queryClient.invalidateQueries({ queryKey: ["projects"] }),
        queryClient.invalidateQueries({ queryKey: ["activity"] }),
      ]);
    },
  });
}

/** A brand's analytics for the last `days` days; keeps the previous period on screen while the next loads. */
export function useBrandStats(brandId: string, days: number) {
  const { status } = useAuth();
  return useQuery({
    queryKey: ["brand-stats", brandId, days] as const,
    queryFn: () => getBackend().analytics.brandStats(brandId, periodStart(days)),
    enabled: status === "authenticated",
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}
