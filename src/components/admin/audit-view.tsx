"use client";

import { ScrollText } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminActions } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { formatDate } from "@/lib/utils/format";
import { adminActionLabel, DataTable } from "./admin-ui";

/** Every action an admin took, with who, when, on whom and why. Kept even if accounts are deleted. */
export function AdminAuditView() {
  const { data, error, refetch, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useAdminActions();

  if (error) return <QueryError error={error} onRetry={() => refetch()} />;
  if (isPending) return <Skeleton className="h-96 rounded-2xl" />;

  const actions = data.pages.flatMap((page) => page.items);
  if (actions.length === 0) {
    return <EmptyState icon={ScrollText} title="No admin actions yet" description="Suspensions, role changes and public link takedowns are recorded here." />;
  }

  return (
    <div className="space-y-4">
      <DataTable>
        <thead>
          <tr>
            <th>When</th>
            <th>Admin</th>
            <th>Action</th>
            <th>Account</th>
            <th>Reason</th>
          </tr>
        </thead>
        <tbody>
          {actions.map((a) => (
            <tr key={a.id}>
              <td className="whitespace-nowrap text-muted-foreground">{formatDate(a.createdAt)}</td>
              <td className="max-w-48 truncate">{a.adminEmail ?? "Deleted admin"}</td>
              <td className="whitespace-nowrap font-medium">
                {adminActionLabel(a.action)}
                {typeof a.details.slug === "string" && <span className="block font-mono text-xs font-normal text-muted-foreground">/p/{a.details.slug}</span>}
              </td>
              <td className="max-w-48 truncate">
                {a.targetUserId ? (
                  <Link href={ROUTES.adminUser(a.targetUserId)} className="hover:text-primary hover:underline">
                    {a.targetEmail ?? a.targetUserId}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">{a.targetEmail ?? "—"} (deleted)</span>
                )}
              </td>
              <td className="max-w-72 text-muted-foreground">{a.reason ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </DataTable>
      {hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? "Loading…" : "Load older"}
          </Button>
        </div>
      )}
    </div>
  );
}
