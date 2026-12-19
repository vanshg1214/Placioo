import { Suspense } from "react";

import { AuthGuard } from "@/components/layout/auth-guard";
import { PageSkeleton } from "@/components/layout/page-skeleton";

/** Signed-in pages made for printing: no sidebar or header around them. */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AuthGuard>{children}</AuthGuard>
    </Suspense>
  );
}
