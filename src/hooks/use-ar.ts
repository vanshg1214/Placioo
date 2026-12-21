"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { generateArModel, type GenerateStage } from "@/lib/ar/generate";
import { DEFAULT_AR_CONFIG, parseArConfig, type ArConfig, type ArPlacement } from "@/lib/ar/schema";
import { arSourceHash } from "@/lib/ar/source-hash";
import { getBackend, type UploadProgress } from "@/lib/data";
import type { EditorConfig } from "@/lib/editor/schema";
import { productKeys } from "./use-products";

const keys = {
  config: (productId: string) => ["ar-config", productId] as const,
  modelUrl: (productId: string, bakedAt: string) => ["ar-model-url", productId, bakedAt] as const,
  currentHash: (transform: unknown, materials: unknown, placement: unknown) =>
    ["ar-current-hash", JSON.stringify(transform), JSON.stringify(materials), placement] as const,
};

/** Signed URLs last an hour; refresh a little before that. */
const URL_REFRESH_MS = 45 * 60 * 1000;

export function useArConfig(productId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.config(productId),
    queryFn: () => getBackend().ar.getConfig(productId),
    enabled: status === "authenticated",
  });
}

/**
 * Saves a change to the AR settings. Callers pass only what changed; it is merged
 * into the LATEST settings (not whatever the screen last rendered), so two quick
 * changes never overwrite each other. Saves run one at a time, in order.
 */
export function useSaveArConfig(productId: string) {
  const queryClient = useQueryClient();
  const key = keys.config(productId);
  return useMutation<ArConfig, Error, Partial<ArConfig>, { previous: ArConfig | undefined }>({
    scope: { id: `ar-config:${productId}` },
    // The change itself travels via onMutate, which has already merged every change so far into the
    // cache; this just persists that latest merged result.
    mutationFn: () => getBackend().ar.saveConfig(productId, queryClient.getQueryData<ArConfig>(key) ?? DEFAULT_AR_CONFIG),
    // Show the new settings immediately (synchronously, before any await); roll back if saving fails.
    onMutate: (patch) => {
      void queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<ArConfig>(key);
      queryClient.setQueryData(key, parseArConfig({ ...(previous ?? DEFAULT_AR_CONFIG), ...patch }));
      return { previous };
    },
    onError: (_error, _config, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

/** URL of the generated AR file, or null when none exists. Keyed by build time so a rebuild refetches it. */
export function useArModelUrl(productId: string, bakedAt: string | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.modelUrl(productId, bakedAt ?? "none"),
    queryFn: () => getBackend().ar.getModelUrl(productId),
    enabled: status === "authenticated" && bakedAt !== undefined,
    staleTime: URL_REFRESH_MS,
  });
}

/** Fingerprint of the product's CURRENT edits, to compare with the one the AR file was built from. */
export function useCurrentArHash(saved: EditorConfig | undefined, placement: ArPlacement | undefined) {
  return useQuery({
    queryKey: keys.currentHash(saved?.transform, saved?.materials, placement),
    queryFn: () => arSourceHash(saved!.transform, saved!.materials, placement!),
    enabled: saved !== undefined && placement !== undefined,
    staleTime: Infinity,
  });
}

export function useGenerateAr(projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      productId,
      onStage,
      onProgress,
    }: {
      productId: string;
      onStage?: (stage: GenerateStage) => void;
      onProgress?: UploadProgress;
    }) => generateArModel({ backend: getBackend(), productId, onStage, onProgress }),
    onSuccess: (_result, { productId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: productKeys.detail(productId) }),
        queryClient.invalidateQueries({ queryKey: productKeys.list(projectId) }),
      ]),
  });
}
