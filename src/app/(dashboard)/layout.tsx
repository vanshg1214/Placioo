import { Suspense } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { AuthGuard } from "@/components/layout/auth-guard";
import { PageSkeleton } from "@/components/layout/page-skeleton";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    // The shell reads the pathname and route params at request time, so it
    // streams in behind a Suspense boundary (required by Cache Components).
    <Suspense fallback={<PageSkeleton />}>
      <AuthGuard>
        <AppShell>{children}</AppShell>
      </AuthGuard>
    </Suspense>
  );
}
