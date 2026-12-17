import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

type CheckboxProps = Omit<React.ComponentProps<"input">, "type">;

/** A native checkbox (works with react-hook-form's register) drawn to match the fields. */
export function Checkbox({ className, ...props }: CheckboxProps) {
  return (
    <span className={cn("relative inline-flex size-[18px] shrink-0", className)}>
      <input
        type="checkbox"
        className="peer size-full cursor-pointer appearance-none rounded-[5px] border border-input bg-background shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors outline-none checked:border-primary checked:bg-primary hover:border-[#c6c6cc] checked:hover:border-primary focus-visible:ring-4 focus-visible:ring-brand/15 aria-invalid:border-destructive aria-invalid:ring-4 aria-invalid:ring-destructive/12"
        {...props}
      />
      <Check
        aria-hidden
        strokeWidth={3}
        className="pointer-events-none absolute inset-0 m-auto size-3 text-white opacity-0 peer-checked:opacity-100"
      />
    </span>
  );
}
