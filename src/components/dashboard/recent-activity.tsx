"use client";

import { Copy, FolderPlus, Pencil, Trash2, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { Skeleton } from "@/components/ui/skeleton";
import { useRecentActivity } from "@/hooks/use-projects";
import { ROUTES } from "@/lib/constants";
import { formatRelativeTime } from "@/lib/utils/format";
import type { ActivityAction, ActivityEntry } from "@/types/domain";

const VERBS: Record<ActivityAction, { icon: LucideIcon; verb: string }> = {
  "project.created": { icon: FolderPlus, verb: "Created" },
  "project.renamed": { icon: Pencil, verb: "Renamed to" },
  "project.duplicated": { icon: Copy, verb: "Duplicated as" },
  "project.deleted": { icon: Trash2, verb: "Deleted" },
};

function ActivityRow({ entry }: { entry: ActivityEntry }) {
  const { icon: Icon, verb } = VERBS[entry.action];
  const name = <span className="font-medium text-foreground">{entry.projectName}</span>;

  return (
    <li className="flex items-start gap-3 py-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm text-muted-foreground">
          {verb}{" "}
          {entry.projectId ? (
            <Link href={ROUTES.project(entry.projectId)} className="hover:underline">
              {name}
            </Link>
          ) : (
            name
          )}
        </p>
        <p className="text-xs text-muted-foreground/80">{formatRelativeTime(entry.createdAt)}</p>
      </div>
    </li>
  );
}

export function RecentActivity() {
  const { data, isPending, isError } = useRecentActivity(6);

  return (
    <section aria-labelledby="activity-heading" className="self-start rounded-2xl border border-[#e6e6e9] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <h2 id="activity-heading" className="text-lg font-semibold tracking-[-0.01em]">
        Recent activity
      </h2>

      {isPending ? (
        <div className="mt-4 space-y-4" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : isError ? (
        <p className="mt-4 text-sm text-muted-foreground">Activity is unavailable right now.</p>
      ) : data.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Your project activity will show up here.
        </p>
      ) : (
        <ul className="mt-2 divide-y">
          {data.map((entry) => (
            <ActivityRow key={entry.id} entry={entry} />
          ))}
        </ul>
      )}
    </section>
  );
}
