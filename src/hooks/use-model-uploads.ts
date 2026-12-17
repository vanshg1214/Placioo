"use client";

import { useCallback, useRef, useState } from "react";

import { getErrorMessage } from "@/lib/errors";
import { prepareModel } from "@/lib/models/prepare";
import { nameFromFileName } from "@/lib/schemas/product";
import type { ValidationIssue } from "@/types/domain";
import { useCreateProduct } from "./use-products";

export type UploadStage = "queued" | "checking" | "rendering" | "uploading" | "done" | "rejected" | "failed";

export interface UploadItem {
  id: string;
  fileName: string;
  fileSize: number;
  stage: UploadStage;
  /** 0–1, meaningful while `stage` is "uploading". */
  progress: number;
  /** Validation findings (errors for rejected files, advice for accepted ones). */
  issues: ValidationIssue[];
  /** Set for "failed": why the upload didn't complete. */
  error?: string;
  productId?: string;
}

const TERMINAL: ReadonlySet<UploadStage> = new Set(["done", "rejected", "failed"]);

/**
 * Sequential upload queue for a project: validate → render thumbnail →
 * upload → create product. One file at a time keeps WebGL and memory use
 * predictable even when someone drops twenty models at once.
 */
export function useModelUploads(projectId: string, categoryId: string | null) {
  const createProduct = useCreateProduct(projectId);
  const [items, setItems] = useState<UploadItem[]>([]);

  const files = useRef(new Map<string, File>());
  const queue = useRef<string[]>([]);
  const running = useRef(false);

  const patch = useCallback((id: string, changes: Partial<UploadItem>) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }, []);

  const processOne = useCallback(
    async (id: string) => {
      const file = files.current.get(id);
      if (!file) return;

      try {
        const prepared = await prepareModel(file, (stage) => patch(id, { stage }));
        if (!prepared.ok) {
          patch(id, { stage: "rejected", issues: prepared.issues });
          return;
        }

        patch(id, { stage: "uploading", progress: 0, issues: prepared.issues });
        const product = await createProduct.mutateAsync({
          name: nameFromFileName(file.name),
          categoryId,
          model: prepared.model,
          onProgress: (progress) => patch(id, { progress }),
        });
        patch(id, { stage: "done", progress: 1, productId: product.id });
        files.current.delete(id);
      } catch (error) {
        patch(id, { stage: "failed", error: getErrorMessage(error) });
      }
    },
    [categoryId, createProduct, patch],
  );

  const drain = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      for (let id = queue.current.shift(); id; id = queue.current.shift()) {
        await processOne(id);
      }
    } finally {
      running.current = false;
    }
  }, [processOne]);

  const addFiles = useCallback(
    (selected: File[]) => {
      const added = selected.map((file) => {
        const id = crypto.randomUUID();
        files.current.set(id, file);
        return { id, file };
      });
      setItems((current) => [
        ...current,
        ...added.map(
          ({ id, file }): UploadItem => ({
            id,
            fileName: file.name,
            fileSize: file.size,
            stage: "queued",
            progress: 0,
            issues: [],
          }),
        ),
      ]);
      queue.current.push(...added.map(({ id }) => id));
      void drain();
    },
    [drain],
  );

  const retry = useCallback(
    (id: string) => {
      if (!files.current.has(id)) return;
      patch(id, { stage: "queued", progress: 0, error: undefined, issues: [] });
      queue.current.push(id);
      void drain();
    },
    [drain, patch],
  );

  const dismiss = useCallback((id: string) => {
    files.current.delete(id);
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const clearFinished = useCallback(() => {
    setItems((current) => {
      for (const item of current) if (TERMINAL.has(item.stage)) files.current.delete(item.id);
      return current.filter((item) => !TERMINAL.has(item.stage));
    });
  }, []);

  return {
    items,
    addFiles,
    retry,
    dismiss,
    clearFinished,
    isBusy: items.some((item) => !TERMINAL.has(item.stage)),
  };
}
