/* eslint-disable @next/next/no-img-element -- thumbnails are blob:/signed URLs that next/image can't optimise */
import { Box } from "lucide-react";

import { cn } from "@/lib/utils";

interface ProductThumbnailProps {
  name: string;
  url: string | null;
  className?: string;
}

/** Product preview image, or a neutral placeholder when none could be rendered. */
export function ProductThumbnail({ name, url, className }: ProductThumbnailProps) {
  if (url) {
    return <img src={url} alt={`${name} preview`} loading="lazy" className={cn("size-full object-contain", className)} />;
  }
  return (
    <div aria-hidden className={cn("flex size-full items-center justify-center bg-secondary text-muted-foreground", className)}>
      <Box className="size-10 opacity-60" strokeWidth={1.5} />
    </div>
  );
}
