"use client";

import { History } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminEvents } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { formatBytes, formatDate, formatRelativeTime, pluralize } from "@/lib/utils/format";
import type { AdminEvent, EventQuery } from "@/types/admin";
import { eventLabel } from "./admin-ui";

/** Extra detail for an event, from its metadata, in plain words. */
function eventDetail(event: AdminEvent): string | null {
  const m = event.metadata;
  const parts: string[] = [];
  if (typeof m.from === "string" && typeof m.to === "string") parts.push(`${m.from} → ${m.to}`);
  else if (typeof m.from === "string") parts.push(`was “${m.from}”`);
  if (typeof m.products === "number") parts.push(pluralize(m.products, "product"));
  if (typeof m.version === "number") parts.push(`version ${m.version}`);
  if (typeof m.file_size === "number") parts.push(formatBytes(m.file_size));
  if (typeof m.provider === "string" && event.action === "user.signed_up") parts.push(`via ${m.provider}`);
  if (typeof m.role === "string") parts.push(`now ${m.role}`);
  if (typeof m.reason === "string") parts.push(`reason: ${m.reason}`);
  return parts.length ? parts.join(" · ") : null;
}

interface ActivityFeedProps {
  query: Omit<EventQuery, "before">;
  /** Show "Load more" (default true). */
  paged?: boolean;
  /** Hide the account column, e.g. on that account's own page. */
  hideAccount?: boolean;
}

export function ActivityFeed({ query, paged = true, hideAccount = false }: ActivityFeedProps) {
  const { data, error, refetch, isPending, hasNextPage, fetchNextPage, isFetchingNextPage } = useAdminEvents(query);

  if (error) return <QueryError error={error} onRetry={() => refetch()} />;
  if (isPending) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-12 rounded-xl" />
        ))}
      </div>
    );
  }

  const events = data.pages.flatMap((page) => page.items);
  if (events.length === 0) {
    return <EmptyState icon={History} title="No activity yet" description="Sign-ups, uploads and publishing show up here as they happen." />;
  }

  return (
    <div className="space-y-3">
      <ol className="divide-y rounded-2xl border bg-card">
        {events.map((event) => {
          const detail = eventDetail(event);
          const byAdmin = event.actorId && event.actorId !== event.userId;
          return (
            <li key={event.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:gap-4">
              <time
                dateTime={event.createdAt}
                title={formatDate(event.createdAt)}
                className="w-28 shrink-0 text-xs text-muted-foreground tabular-nums"
              >
                {formatRelativeTime(event.createdAt)}
              </time>
              {!hideAccount && (
                <Link
                  href={ROUTES.adminUser(event.userId)}
                  className="w-56 shrink-0 truncate font-medium hover:text-primary hover:underline"
                >
                  {event.userEmail ?? "Deleted account"}
                </Link>
              )}
              <div className="min-w-0 flex-1">
                <span className="font-medium">{eventLabel(event.action)}</span>
                {event.subjectName && event.action.split(".")[0] !== "user" && (
                  <span className="text-muted-foreground"> · {event.subjectName}</span>
                )}
                {detail && <span className="block truncate text-xs text-muted-foreground sm:inline sm:before:content-['_·_']">{detail}</span>}
                {byAdmin && <span className="block text-xs text-muted-foreground">by {event.actorEmail ?? "an admin"}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {paged && hasNextPage && (
        <div className="flex justify-center">
          <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage ? "Loading…" : "Load older activity"}
          </Button>
        </div>
      )}
    </div>
  );
}
