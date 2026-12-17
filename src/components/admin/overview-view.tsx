"use client";

import Link from "next/link";
import { useState } from "react";

import { QueryError } from "@/components/layout/query-error";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminOverview } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { formatBytes, formatCompact, pluralize } from "@/lib/utils/format";
import type { AdminOverview } from "@/types/admin";
import { ActivityFeed } from "./activity-feed";
import { StatTile } from "./admin-ui";

const n = (value: number | undefined) => (value === undefined ? undefined : formatCompact(value));

function formatDay(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Sign-ups per day for 30 days: one series, so one hue (primary) and no legend.
 * Each bar's column is its hover/focus target; the table view has every value.
 */
function SignupsChart({ days }: { days: AdminOverview["signupsByDay"] }) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const shown = active === null ? null : days[active];

  return (
    <figure className="rounded-2xl border bg-card p-5">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-semibold">Sign-ups, last 30 days</span>
        <span className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
          {shown ? `${formatDay(shown.day)}: ${pluralize(shown.count, "sign-up")}` : `${pluralize(total, "sign-up")} in total`}
        </span>
      </figcaption>

      <div className="mt-4 flex gap-3">
        <div className="flex h-36 flex-col justify-between text-right text-xs text-muted-foreground tabular-nums" aria-hidden>
          <span>{max}</span>
          <span>0</span>
        </div>
        <div className="flex-1">
          <div className="flex h-36 items-end gap-0.5 border-b border-border" onPointerLeave={() => setActive(null)}>
            {days.map((d, index) => (
              <button
                key={d.day}
                type="button"
                className="group flex h-full flex-1 items-end outline-none"
                aria-label={`${formatDay(d.day)}: ${pluralize(d.count, "sign-up")}`}
                onPointerEnter={() => setActive(index)}
                onFocus={() => setActive(index)}
                onBlur={() => setActive(null)}
              >
                <span
                  className="w-full rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-75 group-focus-visible:opacity-75 group-focus-visible:ring-2 group-focus-visible:ring-ring"
                  style={{ height: d.count === 0 ? 0 : `max(3px, ${(d.count / max) * 100}%)` }}
                />
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between text-xs text-muted-foreground" aria-hidden>
            <span>{days[0] && formatDay(days[0].day)}</span>
            <span>{days.at(-1) && formatDay(days.at(-1)!.day)}</span>
          </div>
        </div>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Show as table</summary>
        <table className="mt-2 w-full max-w-xs text-left">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-1 font-medium">Day</th>
              <th className="py-1 text-right font-medium">Sign-ups</th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((d) => (
              <tr key={d.day} className="border-t">
                <td className="py-1">{formatDay(d.day)}</td>
                <td className="py-1 text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

export function AdminOverviewView() {
  const { data, error, refetch } = useAdminOverview();

  if (error) return <QueryError error={error} onRetry={() => refetch()} />;
  const users = data?.users;
  const content = data?.content;

  return (
    <div className="space-y-8">
      <section aria-labelledby="admin-users-heading" className="space-y-3">
        <h2 id="admin-users-heading" className="text-sm font-semibold text-muted-foreground">
          Accounts
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Total accounts" value={n(users?.total)} detail={users && `${users.new7d} new in the last 7 days`} />
          <StatTile label="Signed in, last 7 days" value={n(users?.activeLast7d)} />
          <StatTile label="New, last 30 days" value={n(users?.new30d)} />
          <StatTile
            label="Suspended"
            value={n(users?.suspended)}
            detail={users && `${pluralize(users.admins, "admin")} on the platform`}
          />
        </div>
      </section>

      <section aria-labelledby="admin-content-heading" className="space-y-3">
        <h2 id="admin-content-heading" className="text-sm font-semibold text-muted-foreground">
          Content
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Products" value={n(content?.products)} detail={content && `in ${pluralize(content.projects, "project")}`} />
          <StatTile label="AR-ready products" value={n(content?.arReady)} />
          <StatTile
            label="Live public links"
            value={n(content?.liveSites)}
            detail={content && (content.takenDownSites ? `${content.takenDownSites} taken down` : undefined)}
          />
          <StatTile label="Published products" value={n(content?.publishedProducts)} detail={content && `${formatBytes(content.storageBytes)} stored`} />
        </div>
      </section>

      {data ? <SignupsChart days={data.signupsByDay} /> : <Skeleton className="h-64 rounded-2xl" />}

      <section aria-labelledby="admin-recent-heading" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 id="admin-recent-heading" className="text-sm font-semibold text-muted-foreground">
            Latest activity
          </h2>
          <Link href={ROUTES.adminActivity} className="text-sm font-medium text-primary hover:underline">
            All activity
          </Link>
        </div>
        <ActivityFeed query={{ limit: 10 }} paged={false} />
      </section>
    </div>
  );
}
