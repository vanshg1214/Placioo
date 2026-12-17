import { CircleAlert, CircleCheck, CircleX, type LucideIcon } from "lucide-react";

import { Card, PanelSection } from "@/components/editor/controls";
import { summariseChecklist, type CheckItem, type CheckStatus } from "@/lib/ar/checklist";
import { cn } from "@/lib/utils";

const ICON: Record<CheckStatus, { icon: LucideIcon; className: string; label: string }> = {
  pass: { icon: CircleCheck, className: "text-success", label: "Good" },
  warn: { icon: CircleAlert, className: "text-warning", label: "Worth a look" },
  fail: { icon: CircleX, className: "text-destructive", label: "Needs fixing" },
};

/** Pre-flight list: everything that makes AR look wrong or load slowly, each with how to fix it. */
export function ArChecklistCard({ items }: { items: readonly CheckItem[] }) {
  const { fails, warns, ready } = summariseChecklist(items);

  const summary = !ready
    ? `${fails} ${fails === 1 ? "thing needs" : "things need"} fixing before AR will work well`
    : warns > 0
      ? `Ready, with ${warns} ${warns === 1 ? "suggestion" : "suggestions"}`
      : "Everything looks good for AR";

  return (
    <PanelSection className="p-0" title="AR checklist" note={summary} card={false}>
      <Card className="space-y-0 divide-y p-0">
        {items.map((item) => {
          const { icon: Icon, className, label } = ICON[item.status];
          return (
            <div key={item.id} className="flex gap-3.5 p-4">
              <Icon className={cn("mt-0.5 size-5 shrink-0", className)} aria-hidden />
              <div className="min-w-0">
                <p className="text-sm font-medium">
                  {item.title} <span className="sr-only">({label})</span>
                </p>
                <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-muted-foreground">{item.detail}</p>
              </div>
            </div>
          );
        })}
      </Card>
    </PanelSection>
  );
}
