"use client";

import { useState } from "react";

import { NativeSelect } from "@/components/ui/native-select";
import { ActivityFeed } from "./activity-feed";
import { EVENT_GROUPS } from "./admin-ui";

/** Everything that happens on the platform, newest first, filterable by kind. */
export function AdminActivityView() {
  const [group, setGroup] = useState("");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Recorded by the database as it happens, so it can&apos;t be skipped or edited from the app.
        </p>
        <NativeSelect aria-label="Filter activity" value={group} onChange={(e) => setGroup(e.target.value)}>
          {EVENT_GROUPS.map((g) => (
            <option key={g.value} value={g.value}>
              {g.label}
            </option>
          ))}
        </NativeSelect>
      </div>
      <ActivityFeed query={{ action: group || undefined, limit: 50 }} />
    </div>
  );
}
