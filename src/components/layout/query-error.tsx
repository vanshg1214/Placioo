import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/errors";

interface QueryErrorProps {
  error: unknown;
  onRetry: () => void;
  title?: string;
}

/** Consistent failure state for any data fetch, with a retry action. */
export function QueryError({ error, onRetry, title = "Couldn't load this" }: QueryErrorProps) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center rounded-2xl border border-destructive/20 bg-destructive/5 px-6 py-12 text-center"
    >
      <AlertTriangle className="size-8 text-destructive" aria-hidden />
      <h3 className="mt-4 text-base font-semibold">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">{getErrorMessage(error)}</p>
      <Button variant="outline" className="mt-5" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
