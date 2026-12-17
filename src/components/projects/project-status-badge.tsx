import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ProjectStatus } from "@/types/domain";

const CONFIG: Record<ProjectStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-secondary text-muted-foreground" },
  published: { label: "Published", className: "bg-success-soft text-success" },
};

export function ProjectStatusBadge({
  status,
  className,
}: {
  status: ProjectStatus;
  className?: string;
}) {
  const { label, className: tone } = CONFIG[status];
  return (
    <Badge variant="secondary" className={cn("gap-1.5 font-medium", tone, className)}>
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", status === "published" ? "bg-success" : "bg-muted-foreground/60")}
      />
      {label}
    </Badge>
  );
}
