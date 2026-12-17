"use client";

import { CheckCircle2, CircleAlert, FileBox, Loader2, RotateCw, X } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { UploadItem, UploadStage } from "@/hooks/use-model-uploads";
import { ROUTES } from "@/lib/constants";
import { formatBytes } from "@/lib/utils/format";
import { cn } from "@/lib/utils";
import { ValidationIssues } from "./validation-issues";

const STAGE_LABEL: Record<UploadStage, string> = {
  queued: "Waiting…",
  checking: "Checking file…",
  rendering: "Creating preview…",
  uploading: "Uploading…",
  done: "Added",
  rejected: "Couldn't use this file",
  failed: "Upload failed",
};

interface UploadQueueProps {
  projectId: string;
  items: readonly UploadItem[];
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
  onClearFinished: () => void;
}

export function UploadQueue({ projectId, items, onRetry, onDismiss, onClearFinished }: UploadQueueProps) {
  if (items.length === 0) return null;

  const finished = items.filter((item) => ["done", "rejected", "failed"].includes(item.stage)).length;

  return (
    <section aria-label="Uploads" className="rounded-2xl border bg-card">
      <header className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="text-sm font-semibold">
          Uploads <span className="font-normal text-muted-foreground">· {finished} of {items.length} finished</span>
        </h2>
        {finished > 0 && (
          <Button variant="ghost" size="sm" onClick={onClearFinished}>
            Clear finished
          </Button>
        )}
      </header>

      <ul className="divide-y">
        {items.map((item) => (
          <li key={item.id} className="px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
                <StageIcon stage={item.stage} />
              </span>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.fileName}</p>
                <p
                  className={cn(
                    "text-xs",
                    item.stage === "rejected" || item.stage === "failed" ? "text-destructive" : "text-muted-foreground",
                  )}
                  aria-live="polite"
                >
                  {STAGE_LABEL[item.stage]} · {formatBytes(item.fileSize)}
                </p>
              </div>

              {item.stage === "done" && item.productId && (
                <Button variant="outline" size="sm" render={<Link href={ROUTES.product(projectId, item.productId)} />} nativeButton={false}>
                  Open
                </Button>
              )}
              {item.stage === "failed" && (
                <Button variant="outline" size="sm" onClick={() => onRetry(item.id)}>
                  <RotateCw /> Retry
                </Button>
              )}
              {["done", "rejected", "failed"].includes(item.stage) && (
                <Button variant="ghost" size="icon-sm" aria-label={`Dismiss ${item.fileName}`} onClick={() => onDismiss(item.id)}>
                  <X />
                </Button>
              )}
            </div>

            {item.stage === "uploading" && (
              <Progress value={Math.round(item.progress * 100)} className="mt-2.5" aria-label={`Uploading ${item.fileName}`} />
            )}
            {item.stage === "failed" && item.error && (
              <p role="alert" className="mt-2 text-xs text-destructive">
                {item.error}
              </p>
            )}
            {item.issues.length > 0 && <ValidationIssues issues={item.issues} className="mt-2.5 pl-12" />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function StageIcon({ stage }: { stage: UploadStage }) {
  switch (stage) {
    case "done":
      return <CheckCircle2 className="size-5 text-success" aria-hidden />;
    case "rejected":
    case "failed":
      return <CircleAlert className="size-5 text-destructive" aria-hidden />;
    case "queued":
      return <FileBox className="size-5 text-muted-foreground" aria-hidden />;
    default:
      return <Loader2 className="size-5 animate-spin text-primary" aria-hidden />;
  }
}
