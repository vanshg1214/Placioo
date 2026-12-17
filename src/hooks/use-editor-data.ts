"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { getBackend } from "@/lib/data";
import type { Look } from "@/lib/editor/schema";

const keys = {
  appearance: (productId: string) => ["appearance", productId] as const,
  presets: (projectId: string) => ["look-presets", projectId] as const,
};

/**
 * The saved editor state. It is loaded once when the editor opens and then
 * owned by the editor's own store, so it never refetches in the background
 * (that would overwrite in-progress edits).
 */
export function useAppearance(productId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.appearance(productId),
    queryFn: () => getBackend().appearances.get(productId),
    enabled: status === "authenticated",
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useLookPresets(projectId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: keys.presets(projectId),
    queryFn: () => getBackend().lookPresets.list(projectId),
    enabled: status === "authenticated",
  });
}

export function useLookPresetMutations(projectId: string) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: keys.presets(projectId) });
  const repo = () => getBackend().lookPresets;

  return {
    create: useMutation({
      mutationFn: ({ name, look }: { name: string; look: Look }) => repo().create(projectId, name, look),
      onSuccess: refresh,
    }),
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) => repo().rename(id, name),
      onSuccess: refresh,
    }),
    duplicate: useMutation({ mutationFn: (id: string) => repo().duplicate(id), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: string) => repo().remove(id), onSuccess: refresh }),
  };
}
