import { CircleCheck, Info, Smartphone, TriangleAlert, type LucideIcon } from "lucide-react";

import type { ArSupport, ArSupportState } from "@/lib/ar/device";
import { cn } from "@/lib/utils";

const STYLE: Record<ArSupportState, { icon: LucideIcon; tone: string; icon_: string }> = {
  ready: { icon: CircleCheck, tone: "border-success/30 bg-success-soft", icon_: "text-success" },
  scan: { icon: Smartphone, tone: "border-primary/20 bg-accent/60", icon_: "text-primary" },
  "needs-model": { icon: Info, tone: "border-primary/20 bg-accent/60", icon_: "text-primary" },
  disabled: { icon: Info, tone: "bg-muted/60", icon_: "text-muted-foreground" },
  "in-app-browser": { icon: TriangleAlert, tone: "border-warning/30 bg-warning-soft", icon_: "text-warning" },
  insecure: { icon: TriangleAlert, tone: "border-warning/30 bg-warning-soft", icon_: "text-warning" },
  unsupported: { icon: TriangleAlert, tone: "border-warning/30 bg-warning-soft", icon_: "text-warning" },
};

/** One plain-language answer to "can I start AR on this device, and if not, what do I do?" */
export function ArSupportBanner({ support, className }: { support: ArSupport; className?: string }) {
  const { icon: Icon, tone, icon_ } = STYLE[support.state];
  return (
    <div role="status" aria-live="polite" className={cn("flex gap-3.5 rounded-2xl border p-4", tone, className)}>
      <Icon className={cn("mt-0.5 size-5 shrink-0", icon_)} aria-hidden />
      <div>
        <p className="text-sm font-semibold">{support.title}</p>
        <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-muted-foreground">{support.message}</p>
      </div>
    </div>
  );
}
