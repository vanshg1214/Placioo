"use client";

import { RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ModelViewer } from "@/components/models/model-viewer";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useModelUrl, useReplaceModel } from "@/hooks/use-products";
import { getErrorMessage } from "@/lib/errors";
import { MODEL_ACCEPT } from "@/lib/models/constants";
import { prepareModel } from "@/lib/models/prepare";
import { formatBytes, formatCompact, formatDimensions } from "@/lib/utils/format";
import type { Product, ValidationIssue } from "@/types/domain";
import { ValidationIssues } from "./validation-issues";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function ModelPanel({ product }: { product: Product }) {
  const { model } = product;
  const { data: modelUrl, isError } = useModelUrl(product.id, model?.id);
  const replaceModel = useReplaceModel(product.projectId);

  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<"idle" | "checking" | "rendering" | "uploading">("idle");
  const [progress, setProgress] = useState(0);
  const [rejection, setRejection] = useState<ValidationIssue[]>([]);

  async function handleReplace(file: File | undefined) {
    if (!file) return;
    setRejection([]);
    try {
      const prepared = await prepareModel(file, setStage);
      if (!prepared.ok) {
        setRejection(prepared.issues);
        return;
      }
      setStage("uploading");
      setProgress(0);
      await replaceModel.mutateAsync({ id: product.id, model: prepared.model, onProgress: setProgress });
      toast.success("3D model replaced");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStage("idle");
      if (input.current) input.current.value = "";
    }
  }

  const busy = stage !== "idle";

  return (
    <section aria-labelledby="model-heading" className="space-y-4">
      <div className="overflow-hidden rounded-2xl border bg-card">
        {modelUrl ? (
          <ModelViewer src={modelUrl} alt={`3D model of ${product.name}`} className="aspect-[4/3] w-full sm:aspect-[16/11]" />
        ) : (
          <div className="flex aspect-[4/3] items-center justify-center bg-muted text-sm text-muted-foreground sm:aspect-[16/11]">
            {isError ? "The 3D model couldn't be loaded." : "Loading…"}
          </div>
        )}
      </div>

      <div className="rounded-2xl border bg-card p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id="model-heading" className="text-sm font-semibold">
              3D model
            </h2>
            {model && (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {model.fileName} · {formatBytes(model.fileSize)} · {model.format.toUpperCase()}
              </p>
            )}
          </div>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            <RefreshCw className={busy ? "animate-spin" : undefined} /> {busy ? "Working…" : "Replace model"}
          </Button>
          <input
            ref={input}
            type="file"
            accept={MODEL_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label="Choose a replacement 3D model"
            onChange={(event) => handleReplace(event.target.files?.[0])}
          />
        </div>

        {busy && (
          <div className="mt-3" role="status" aria-live="polite">
            <p className="text-xs text-muted-foreground">
              {stage === "checking" ? "Checking file…" : stage === "rendering" ? "Creating preview…" : "Uploading…"}
            </p>
            {stage === "uploading" && <Progress value={Math.round(progress * 100)} className="mt-2" aria-label="Upload progress" />}
          </div>
        )}

        {rejection.length > 0 && (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3">
            <p className="mb-2 text-xs font-semibold text-destructive">That file can&apos;t be used</p>
            <ValidationIssues issues={rejection} />
          </div>
        )}

        {model && (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Stat label="Triangles" value={formatCompact(model.stats.triangles)} />
              <Stat label="Vertices" value={formatCompact(model.stats.vertices)} />
              <Stat label="Materials" value={String(model.stats.materials)} />
              <Stat label="Textures" value={String(model.stats.textures)} />
              <Stat
                label="Largest texture"
                value={model.stats.maxTextureSize ? `${model.stats.maxTextureSize}px` : "—"}
              />
              <Stat label="Real-world size" value={model.stats.size ? formatDimensions(model.stats.size) : "—"} />
            </dl>
            {model.issues.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-xs font-semibold">Quality notes</h3>
                <ValidationIssues issues={model.issues} />
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
