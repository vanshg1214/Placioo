import { AlertCircle, CheckCircle2, Info } from "lucide-react";

import { cn } from "@/lib/utils";

type FormAlertVariant = "error" | "success" | "info";

const STYLES: Record<FormAlertVariant, { box: string; icon: typeof Info }> = {
  error: { box: "border-destructive/25 bg-destructive/5 text-destructive", icon: AlertCircle },
  success: { box: "border-success/25 bg-success-soft text-success", icon: CheckCircle2 },
  info: { box: "border-accent-foreground/15 bg-accent text-accent-foreground", icon: Info },
};

interface FormAlertProps {
  variant?: FormAlertVariant;
  children: React.ReactNode;
  className?: string;
}

/** Inline banner for form-level feedback. Errors are announced to screen readers. */
export function FormAlert({ variant = "error", children, className }: FormAlertProps) {
  const { box, icon: Icon } = STYLES[variant];
  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={cn("flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm", box, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
