"use client";

import { ArrowLeft, UserX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminAccount, useAdminActions, useSetAccountRole, useSetAccountStatus } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/utils/format";
import type { AdminAccountDetail } from "@/types/admin";
import { ActivityFeed } from "./activity-feed";
import { AccountStatusBadge, adminActionLabel, ConfirmDialog, DataTable, RoleBadge, SiteStateBadge, StatTile } from "./admin-ui";
import { SiteModeration } from "./site-moderation";

type Dialog = "suspend" | "reactivate" | "make_admin" | "remove_admin" | null;

function AccountActions({ account }: { account: AdminAccountDetail }) {
  const { user } = useAuth();
  const setStatus = useSetAccountStatus();
  const setRole = useSetAccountRole();
  const [dialog, setDialog] = useState<Dialog>(null);
  const open = (name: Dialog) => (next: boolean) => setDialog(next ? name : null);
  const label = account.fullName ?? account.email ?? "this account";

  if (account.id === user?.id) {
    return <p className="text-sm text-muted-foreground">This is your account. Another admin must change its role or status.</p>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {account.status === "active" ? (
        <Button
          variant="outline"
          className="text-destructive"
          onClick={() => setDialog("suspend")}
          disabled={account.role === "admin"}
          title={account.role === "admin" ? "Remove admin access first" : undefined}
        >
          Suspend account
        </Button>
      ) : (
        <Button variant="outline" onClick={() => setDialog("reactivate")}>
          Reactivate account
        </Button>
      )}
      {account.role === "admin" ? (
        <Button variant="outline" onClick={() => setDialog("remove_admin")}>
          Remove admin access
        </Button>
      ) : (
        <Button variant="outline" onClick={() => setDialog("make_admin")} disabled={account.status !== "active"}>
          Make admin
        </Button>
      )}

      <ConfirmDialog
        open={dialog === "suspend"}
        onOpenChange={open("suspend")}
        title={`Suspend ${label}?`}
        description="They are blocked from all of their projects and files, and their public links stop working, until an admin reactivates the account. Nothing is deleted."
        confirmLabel="Suspend account"
        destructive
        reasonLabel="Reason"
        reasonPlaceholder="e.g. Repeated uploads of copyrighted models."
        onConfirm={async (reason) => {
          await setStatus.mutateAsync({ userId: account.id, status: "suspended", reason });
          toast.success("Account suspended");
        }}
      />
      <ConfirmDialog
        open={dialog === "reactivate"}
        onOpenChange={open("reactivate")}
        title={`Reactivate ${label}?`}
        description="They get their projects back, and their public links work again (except any that were taken down)."
        confirmLabel="Reactivate"
        onConfirm={async () => {
          await setStatus.mutateAsync({ userId: account.id, status: "active" });
          toast.success("Account reactivated");
        }}
      />
      <ConfirmDialog
        open={dialog === "make_admin"}
        onOpenChange={open("make_admin")}
        title={`Make ${label} an admin?`}
        description="Admins can see every account and its activity, suspend accounts and take down public links. Only give this to people you trust."
        confirmLabel="Make admin"
        onConfirm={async () => {
          await setRole.mutateAsync({ userId: account.id, role: "admin" });
          toast.success("Admin access given");
        }}
      />
      <ConfirmDialog
        open={dialog === "remove_admin"}
        onOpenChange={open("remove_admin")}
        title={`Remove admin access from ${label}?`}
        description="They keep their account and projects but can no longer open the admin panel."
        confirmLabel="Remove admin access"
        onConfirm={async () => {
          await setRole.mutateAsync({ userId: account.id, role: "user" });
          toast.success("Admin access removed");
        }}
      />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm">{children}</dd>
    </div>
  );
}

const when = (iso: string | null, empty = "—") => (iso ? <span title={formatDate(iso)}>{formatRelativeTime(iso)}</span> : empty);

function AdminLog({ userId }: { userId: string }) {
  const { data } = useAdminActions(userId);
  const actions = data?.pages.flatMap((page) => page.items) ?? [];
  if (actions.length === 0) return <p className="text-sm text-muted-foreground">No admin has acted on this account.</p>;
  return (
    <ol className="divide-y rounded-2xl border bg-card text-sm">
      {actions.map((a) => (
        <li key={a.id} className="px-4 py-3">
          <span className="font-medium">{adminActionLabel(a.action)}</span>
          <span className="text-muted-foreground"> by {a.adminEmail ?? "a deleted admin"} · {formatRelativeTime(a.createdAt)}</span>
          {a.reason && <span className="block text-muted-foreground">Reason: {a.reason}</span>}
        </li>
      ))}
    </ol>
  );
}

export function AdminUserDetailView({ userId }: { userId: string }) {
  const { data: account, error, refetch, isPending } = useAdminAccount(userId);

  const back = (
    <Link href={ROUTES.adminUsers} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> All users
    </Link>
  );

  if (error) return <QueryError error={error} onRetry={() => refetch()} />;
  if (isPending) return <Skeleton className="h-96 rounded-2xl" />;
  if (!account) {
    return (
      <div className="space-y-4">
        {back}
        <EmptyState icon={UserX} title="Account not found" description="It may have been deleted." />
      </div>
    );
  }

  const s = account.stats;
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        {back}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-xl font-semibold">{account.fullName ?? account.email}</h2>
              <AccountStatusBadge status={account.status} />
              <RoleBadge role={account.role} />
            </div>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {[account.email, account.companyName].filter(Boolean).join(" · ")}
            </p>
          </div>
          <AccountActions account={account} />
        </div>
        {account.status === "suspended" && (
          <p className="rounded-xl border border-destructive/25 bg-destructive/5 px-4 py-3 text-sm text-destructive">
            Suspended {when(account.suspendedAt)}
            {account.suspendedReason && <> · Reason: {account.suspendedReason}</>}
          </p>
        )}
      </div>

      <dl className="grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Joined">{formatDate(account.createdAt)}</Fact>
        <Fact label="Last sign-in">{when(account.lastSignInAt, "Never")}</Fact>
        <Fact label="Signed up with">{account.signupProvider === "google" ? "Google" : "Email & password"}</Fact>
        <Fact label="Email confirmed">{account.emailConfirmedAt ? formatDate(account.emailConfirmedAt) : "Not yet"}</Fact>
        <Fact label="Accepted terms">{account.termsAcceptedAt ? formatDate(account.termsAcceptedAt) : "No record"}</Fact>
        <Fact label="Storage used">{formatBytes(s.storageBytes)}</Fact>
        <Fact label="Account id">
          <span className="font-mono text-xs">{account.id}</span>
        </Fact>
      </dl>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="Projects" value={String(s.projects)} />
        <StatTile label="Products" value={String(s.products)} detail={`${s.activeProducts} active`} />
        <StatTile label="AR-ready" value={String(s.arReady)} />
        <StatTile label="Live public links" value={String(s.liveSites)} />
        <StatTile label="Published products" value={String(s.publishedProducts)} />
      </div>

      <section className="space-y-3" aria-labelledby="user-projects-heading">
        <h3 id="user-projects-heading" className="text-sm font-semibold text-muted-foreground">
          Projects and public links
        </h3>
        {account.projects.length === 0 ? (
          <p className="text-sm text-muted-foreground">No projects yet.</p>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Project</th>
                <th className="text-right">Products</th>
                <th className="text-right">AR-ready</th>
                <th>Public links</th>
                <th className="text-right">Published products</th>
                <th>Last change</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {account.projects.map((project) => (
                <tr key={project.id}>
                  <td className="max-w-56 truncate font-medium">{project.name}</td>
                  <td className="text-right tabular-nums">{project.products}</td>
                  <td className="text-right tabular-nums">{project.arReady}</td>
                  <td>
                    {project.site ? (
                      <span className="flex flex-col gap-1">
                        <span className="font-mono text-xs">{project.site.brandSlug ? `/p/${project.site.brandSlug} · ${project.site.slug}` : project.site.slug}</span>
                        <SiteStateBadge site={project.site} />
                        {project.site.takenDownReason && (
                          <span className="text-xs text-muted-foreground">{project.site.takenDownReason}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Not published</span>
                    )}
                  </td>
                  <td className="text-right tabular-nums">{project.site?.products ?? 0}</td>
                  <td className="whitespace-nowrap text-muted-foreground">{formatRelativeTime(project.updatedAt)}</td>
                  <td>{project.site && <SiteModeration site={project.site} />}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </section>

      <section className="space-y-3" aria-labelledby="user-activity-heading">
        <h3 id="user-activity-heading" className="text-sm font-semibold text-muted-foreground">
          Activity
        </h3>
        <ActivityFeed query={{ userId: account.id, limit: 25 }} hideAccount />
      </section>

      <section className="space-y-3" aria-labelledby="user-admin-heading">
        <h3 id="user-admin-heading" className="text-sm font-semibold text-muted-foreground">
          Admin actions on this account
        </h3>
        <AdminLog userId={account.id} />
      </section>
    </div>
  );
}
