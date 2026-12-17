"use client";

import { UploadCloud } from "lucide-react";
import { useId, useRef, useState } from "react";

import { MODEL_ACCEPT, MODEL_LIMITS } from "@/lib/models/constants";
import { formatBytes } from "@/lib/utils/format";
import { cn } from "@/lib/utils";

interface UploadDropzoneProps {
  onFiles: (files: File[]) => void;
  className?: string;
}

/** Click-or-drop target for GLB/GLTF files. Validation happens after selection, per file. */
export function UploadDropzone({ onFiles, className }: UploadDropzoneProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  function handleFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (files.length > 0) onFiles(files);
    // Allow choosing the same file again after fixing it.
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Upload 3D models. Drop files here or press Enter to browse."
      onClick={() => inputRef.current?.click()}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        handleFiles(event.dataTransfer.files);
      }}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
        dragging ? "border-primary bg-accent" : "border-input bg-muted/40 hover:border-primary/60 hover:bg-accent/50",
        className,
      )}
    >
      <span className="flex size-12 items-center justify-center rounded-xl bg-accent text-accent-foreground">
        <UploadCloud className="size-6" aria-hidden />
      </span>
      <p className="mt-4 text-base font-semibold">Drop 3D models here, or click to browse</p>
      <p className="mt-1.5 max-w-md text-sm text-muted-foreground">
        GLB or GLTF, up to {formatBytes(MODEL_LIMITS.maxFileBytes)} each. Each model becomes a product. For fast AR, keep
        files under {formatBytes(MODEL_LIMITS.recommendedFileBytes)}.
      </p>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        multiple
        accept={MODEL_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => handleFiles(event.target.files)}
      />
    </div>
  );
}
