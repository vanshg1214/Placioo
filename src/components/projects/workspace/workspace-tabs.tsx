"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface TabDefinition {
  label: string;
  /** Path segment under /projects/[id]. Empty string = overview. */
  segment: string;
  /** Delivery phase that unlocks the tab; tabs with a phase are not navigable yet. */
  availableIn?: string;
}

const TABS: readonly TabDefinition[] = [
  { label: "Overview", segment: "" },
  { label: "Products", segment: "products" },
  { label: "3D Editor", segment: "editor" },
  { label: "AR Experiences", segment: "ar" },
  { label: "Share", segment: "share" },
  { label: "Settings", segment: "settings" },
];

const TAB_BASE =
  "relative -mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50";

export function WorkspaceTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const base = ROUTES.project(projectId);

  return (
    <nav aria-label="Project sections" className="-mx-4 overflow-x-auto overflow-y-hidden border-b px-4 pb-px sm:mx-0 sm:px-0">
      <ul className="flex gap-1">
        {TABS.map((tab) => {
          const href = tab.segment ? `${base}/${tab.segment}` : base;

          if (tab.availableIn) {
            return (
              <li key={tab.label}>
                <span
                  aria-disabled="true"
                  title={`Available in ${tab.availableIn}`}
                  className={cn(TAB_BASE, "cursor-not-allowed border-transparent text-muted-foreground/60")}
                >
                  {tab.label}
                  <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[0.6rem] font-medium">
                    {tab.availableIn}
                  </span>
                </span>
              </li>
            );
          }

          const active = tab.segment ? pathname.startsWith(href) : pathname === base;
          return (
            <li key={tab.label}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  TAB_BASE,
                  active
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
