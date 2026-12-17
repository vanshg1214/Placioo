import { CircleAlert, Info, TriangleAlert, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import type { IssueSeverity, ValidationIssue } from "@/types/domain";

const STYLES: Record<IssueSeverity, { icon: LucideIcon; className: string; label: string }> = {
  error: { icon: CircleAlert, className: "text-destructive", label: "Error" },
  warning: { icon: TriangleAlert, className: "text-warning", label: "Warning" },
  info: { icon: Info, className: "text-muted-foreground", label: "Note" },
};

/** Findings from model validation, most serious first. */
export function ValidationIssues({ issues, className }: { issues: readonly ValidationIssue[]; className?: string }) {
  if (issues.length === 0) return null;
  const order: IssueSeverity[] = ["error", "warning", "info"];
  const sorted = issues.toSorted((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));

  return (
    <ul className={cn("space-y-1.5", className)}>
      {sorted.map((issue) => {
        const { icon: Icon, className: tone, label } = STYLES[issue.severity];
        return (
          <li key={issue.code} className="flex items-start gap-2 text-xs leading-relaxed">
            <Icon className={cn("mt-0.5 size-3.5 shrink-0", tone)} aria-hidden />
            <span>
              <span className="sr-only">{label}: </span>
              {issue.message}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
