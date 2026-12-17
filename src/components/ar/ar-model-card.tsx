"use client";

import { Box, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Card, Notice, PanelSection } from "@/components/editor/controls";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useGenerateAr } from "@/hooks/use-ar";
import type { GenerateStage } from "@/lib/ar/generate";
import { getErrorMessage } from "@/lib/errors";
import { formatBytes, formatDimensions, formatRelativeTime } from "@/lib/utils/format";
import type { Product } from "@/types/domain";

const STAGE_LABEL: Record<GenerateStage, string> = {
  downloading: "Reading your model…",
  baking: "Applying your edits…",
  uploading: "Saving the AR file…",
};

interface ArModelCardProps {
  product: Product;
  /** Whether the AR file matches the current edits; null while that is being worked out. */
  upToDate: boolean | null;
}

/** Status of the generated AR file and the button that (re)builds it. */
export function ArModelCard({ product, upToDate }: ArModelCardProps) {
  const generate = useGenerateAr(product.projectId);
  const [stage, setStage] = useState<GenerateStage | null>(null);
  const [progress, setProgress] = useState(0);
  const [skipped, setSkipped] = useState<string[]>([]);

  const ar = product.model?.ar ?? null;
  const busy = stage !== null;

  async function run() {
    setSkipped([]);
    setProgress(0);
    try {
      const result = await generate.mutateAsync({ productId: product.id, onStage: setStage, onProgress: setProgress });
      setSkipped(result.skipped);
      toast.success(ar ? "AR model updated" : "AR model ready");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setStage(null);
    }
  }

  const status = !ar
    ? { label: "Not generated", className: "bg-secondary text-muted-foreground" }
    : upToDate === false
      ? { label: "Out of date", className: "bg-warning-soft text-warning" }
      : { label: "Up to date", className: "bg-success-soft text-success" };

  return (
    <PanelSection className="p-0"
      title="AR model"
      note="Phones use a separate copy of your model with your size and material edits baked in. Your original upload is never changed."
      card={false}
    >
      <Card>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-10 items-center justify-center rounded-xl bg-ar-soft text-ar">
              <Box className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold">{ar ? "AR-ready file" : "No AR file yet"}</p>
              <p className="text-xs text-muted-foreground">
                {ar ? `${formatBytes(ar.fileSize)} · built ${formatRelativeTime(ar.bakedAt)}` : "Generate it to try AR"}
              </p>
            </div>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-[0.7rem] font-semibold ${status.className}`}>{status.label}</span>
        </div>

        {ar && (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-muted/60 p-3.5 text-[0.8125rem]">
            <div>
              <dt className="text-xs text-muted-foreground">Size in AR</dt>
              <dd className="font-medium tabular-nums">{ar.size ? formatDimensions(ar.size) : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Edits included</dt>
              <dd className="font-medium">
                {[
                  ar.edits.transformApplied && "size & placement",
                  ar.edits.materialsEdited > 0 && `${ar.edits.materialsEdited} material${ar.edits.materialsEdited === 1 ? "" : "s"}`,
                  ar.edits.partsHidden > 0 && `${ar.edits.partsHidden} hidden part${ar.edits.partsHidden === 1 ? "" : "s"}`,
                ]
                  .filter(Boolean)
                  .join(", ") || "none (original model)"}
              </dd>
            </div>
          </dl>
        )}

        {upToDate === false && ar && (
          <Notice tone="warning" title="Your edits changed">
            The size or materials changed since this file was built. Regenerate so AR shows the latest version.
          </Notice>
        )}

        {busy && (
          <div role="status" aria-live="polite" className="space-y-2">
            <p className="text-[0.8125rem] text-muted-foreground">{STAGE_LABEL[stage]}</p>
            {stage === "uploading" && <Progress value={Math.round(progress * 100)} aria-label="Saving the AR file" />}
          </div>
        )}

        <Button
          className="h-11 w-full"
          variant={!ar || upToDate === false ? "default" : "outline"}
          disabled={busy}
          onClick={run}
        >
          {busy ? <Loader2 className="animate-spin" /> : ar ? <RefreshCw /> : <Sparkles />}
          {busy ? "Working…" : ar ? "Regenerate AR model" : "Generate AR model"}
        </Button>

        <p className="text-xs leading-relaxed text-muted-foreground">
          Included: size, placement and material colour and finish. Not included: lights, environment, background and camera.
          Phones light the product from the room around them.
        </p>
      </Card>

      {skipped.length > 0 && (
        <Notice tone="warning" title="Some edits couldn't be applied">
          {skipped.join(" ")}
        </Notice>
      )}
    </PanelSection>
  );
}
