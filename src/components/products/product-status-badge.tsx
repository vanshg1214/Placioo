import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ProductStatus } from "@/types/domain";

const CONFIG: Record<ProductStatus, { label: string; tone: string; dot: string }> = {
  draft: { label: "Draft", tone: "bg-secondary text-muted-foreground", dot: "bg-muted-foreground/60" },
  active: { label: "Active", tone: "bg-success-soft text-success", dot: "bg-success" },
  archived: { label: "Archived", tone: "bg-warning-soft text-warning", dot: "bg-warning" },
};

export function ProductStatusBadge({ status, className }: { status: ProductStatus; className?: string }) {
  const { label, tone, dot } = CONFIG[status];
  return (
    <Badge variant="secondary" className={cn("gap-1.5 font-medium", tone, className)}>
      <span aria-hidden className={cn("size-1.5 rounded-full", dot)} />
      {label}
    </Badge>
  );
}
