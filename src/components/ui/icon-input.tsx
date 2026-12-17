import type { LucideIcon } from "lucide-react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface IconInputProps extends React.ComponentProps<typeof Input> {
  icon: LucideIcon;
}

/** A text field with a leading icon that turns violet while the field has focus. */
export function IconInput({ icon: Icon, className, ...props }: IconInputProps) {
  return (
    <div className="group/field relative">
      <Icon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 size-[1.0625rem] -translate-y-1/2 text-[#8b8b94] transition-colors group-focus-within/field:text-foreground"
      />
      <Input {...props} className={cn("pl-11", className)} />
    </div>
  );
}
