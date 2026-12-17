"use client";

import { ShieldOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { EmptyState } from "@/components/layout/empty-state";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { useIsAdmin } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { cn } from "@/lib/utils";

const TABS = [
  { label: "Overview", href: ROUTES.admin, exact: true },
  { label: "Users", href: ROUTES.adminUsers },
  { label: "Activity", href: ROUTES.adminActivity },
  { label: "Admin log", href: ROUTES.adminAudit },
] as const;

/**
 * Frame of every admin page. Non-admins see a refusal; the database refuses
 * them independently, so this is about clarity, not security.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const isAdmin = useIsAdmin();
  const { backendKind } = useAuth();
  const pathname = usePathname();

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="Admins only"
        description="This area is for platform administrators. Ask an admin if you need access."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[1.75rem]">Admin</h1>
        {backendKind === "local" && (
          <Badge variant="outline" title="Local dev mode shows only the accounts in this browser.">
            This browser only
          </Badge>
        )}
      </div>
      <nav aria-label="Admin" className="-mx-1 flex gap-1 overflow-x-auto border-b px-1">
        {TABS.map((tab) => {
          const active = "exact" in tab ? pathname === tab.href : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "-mb-px border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors",
                active ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </div>
  );
}
