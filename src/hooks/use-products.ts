"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/components/providers/auth-provider";
import { getBackend, type ModelUpload, type UploadProgress } from "@/lib/data";
import type { UpdateProductInput } from "@/lib/schemas/product";

export const productKeys = {
  list: (projectId: string) => ["products", projectId] as const,
  detail: (id: string) => ["product", id] as const,
  images: (productId: string) => ["product-images", productId] as const,
  categories: (projectId: string) => ["categories", projectId] as const,
};

/** Signed URLs last an hour; refresh a little before that so images never go stale on a long session. */
const URL_REFRESH_MS = 45 * 60 * 1000;

export function useProducts(projectId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: productKeys.list(projectId),
    queryFn: () => getBackend().products.list(projectId),
    enabled: status === "authenticated",
    refetchInterval: URL_REFRESH_MS,
  });
}

export function useProduct(id: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: productKeys.detail(id),
    queryFn: () => getBackend().products.get(id),
    enabled: status === "authenticated",
    refetchInterval: URL_REFRESH_MS,
  });
}

/** Short-lived URL of the product's GLB. Keyed by asset id so replacing the model fetches a new one. */
export function useModelUrl(productId: string, assetId: string | undefined) {
  const { status } = useAuth();
  return useQuery({
    queryKey: ["model-url", productId, assetId] as const,
    queryFn: () => getBackend().products.getModelUrl(productId),
    enabled: status === "authenticated" && assetId !== undefined,
    staleTime: URL_REFRESH_MS,
  });
}

export function useProductImages(productId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: productKeys.images(productId),
    queryFn: () => getBackend().products.listImages(productId),
    enabled: status === "authenticated",
    refetchInterval: URL_REFRESH_MS,
  });
}

export function useCategories(projectId: string) {
  const { status } = useAuth();
  return useQuery({
    queryKey: productKeys.categories(projectId),
    queryFn: () => getBackend().categories.list(projectId),
    enabled: status === "authenticated",
  });
}

/**
 * Everything a product change can affect: the project's product list, the
 * product itself, and the project (model count + cover image).
 */
function useRefreshProducts() {
  const queryClient = useQueryClient();
  return (projectId: string, productId?: string) =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: productKeys.list(projectId) }),
      productId ? queryClient.invalidateQueries({ queryKey: productKeys.detail(productId) }) : undefined,
      queryClient.invalidateQueries({ queryKey: ["projects"] }),
    ]);
}

export function useCreateProduct(projectId: string) {
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: ({
      name,
      categoryId,
      model,
      onProgress,
    }: {
      name: string;
      categoryId?: string | null;
      model: ModelUpload;
      onProgress?: UploadProgress;
    }) => getBackend().products.create({ projectId, name, categoryId }, model, onProgress),
    onSuccess: (product) => refresh(projectId, product.id),
  });
}

export function useUpdateProduct(projectId: string) {
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateProductInput }) =>
      getBackend().products.update(id, input),
    onSuccess: (product) => refresh(projectId, product.id),
  });
}

export function useReplaceModel(projectId: string) {
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: ({ id, model, onProgress }: { id: string; model: ModelUpload; onProgress?: UploadProgress }) =>
      getBackend().products.replaceModel(id, model, onProgress),
    onSuccess: (product) => refresh(projectId, product.id),
  });
}

export function useDeleteProduct(projectId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: (id: string) => getBackend().products.remove(id),
    onSuccess: (_result, id) => {
      // Drop the deleted product's own entries so an open detail page never refetches a missing row.
      queryClient.removeQueries({ queryKey: productKeys.detail(id), exact: true });
      queryClient.removeQueries({ queryKey: productKeys.images(id), exact: true });
      return refresh(projectId);
    },
  });
}

export function useAddProductImage(productId: string, projectId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: (file: File) => getBackend().products.addImage(productId, file),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: productKeys.images(productId) });
      await refresh(projectId, productId);
    },
  });
}

export function useRemoveProductImage(productId: string, projectId: string) {
  const queryClient = useQueryClient();
  const refresh = useRefreshProducts();
  return useMutation({
    mutationFn: (imageId: string) => getBackend().products.removeImage(imageId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: productKeys.images(productId) });
      await refresh(projectId, productId);
    },
  });
}

export function useCategoryMutations(projectId: string) {
  const queryClient = useQueryClient();
  const refreshCategories = () => queryClient.invalidateQueries({ queryKey: productKeys.categories(projectId) });
  // Deleting a category un-assigns products, so product lists must refresh too.
  const refreshAll = () =>
    Promise.all([refreshCategories(), queryClient.invalidateQueries({ queryKey: productKeys.list(projectId) })]);

  return {
    create: useMutation({
      mutationFn: (name: string) => getBackend().categories.create(projectId, name),
      onSuccess: refreshCategories,
    }),
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) => getBackend().categories.rename(id, name),
      onSuccess: refreshCategories,
    }),
    remove: useMutation({
      mutationFn: (id: string) => getBackend().categories.remove(id),
      onSuccess: refreshAll,
    }),
  };
}
