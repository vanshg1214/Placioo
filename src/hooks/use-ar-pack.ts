"use client";

import { useState } from "react";
import { toast } from "sonner";

import type { BrandSite } from "@/lib/catalog/snapshot";
import { buildArPack, type PackProgress } from "@/lib/delivery/pack";

/** Builds the AR files pack in the browser and saves it, with progress for the button. */
export function useArPackDownload() {
  const [progress, setProgress] = useState<PackProgress | null>(null);

  async function download(site: BrandSite) {
    if (progress) return;
    setProgress({ done: 0, total: 1 });
    try {
      const pack = await buildArPack(site, window.location.origin, { onProgress: setProgress });
      const url = URL.createObjectURL(pack.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = pack.fileName;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (pack.missing.length > 0) {
        toast.warning(`Downloaded, but ${pack.missing.length} ${pack.missing.length === 1 ? "file was" : "files were"} missing. MISSING.txt in the pack lists them.`);
      } else {
        toast.success("AR files downloaded");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Couldn't make the AR files pack.");
    } finally {
      setProgress(null);
    }
  }

  const label = progress ? `Preparing… ${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%` : null;
  return { download, busy: progress !== null, label };
}
