import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Primary actions, rendered to the right on wide screens. */
  actions?: React.ReactNode;
  className?: string;
  /** "section" for a page inside a project, under the project's own title and tabs. */
  size?: "page" | "section";
}

export function PageHeader({ title, description, actions, className, size = "page" }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1
          className={cn(
            "font-semibold text-foreground",
            size === "page"
              ? "text-[1.75rem] leading-[1.15] tracking-[-0.03em] sm:text-[2rem]"
              : "text-xl leading-tight tracking-[-0.015em]",
          )}
        >
          {title}
        </h1>
        {description && (
          <p className={cn("max-w-2xl leading-relaxed text-muted-foreground", size === "page" ? "mt-2 text-[0.9375rem]" : "mt-1 text-sm")}>{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}
