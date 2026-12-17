"use client";

import { useState } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/ui/form-alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { getErrorMessage } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { siteState, type AdminSiteSummary } from "@/types/admin";
import type { AccountRole, AccountStatus } from "@/types/domain";

// ---------------------------------------------------------------------------
// Badges: state always has a word, never color alone.
// ---------------------------------------------------------------------------

export function AccountStatusBadge({ status }: { status: AccountStatus }) {
  return status === "suspended" ? <Badge variant="destructive">Suspended</Badge> : <Badge variant="secondary">Active</Badge>;
}

export function RoleBadge({ role }: { role: AccountRole }) {
  return role === "admin" ? <Badge>Admin</Badge> : null;
}

export function SiteStateBadge({ site }: { site: Pick<AdminSiteSummary, "isPublished" | "takenDownAt"> }) {
  const state = siteState(site);
  if (state === "taken_down") return <Badge variant="destructive">Taken down</Badge>;
  if (state === "live") return <Badge variant="secondary" className="bg-success-soft text-success">Live</Badge>;
  return <Badge variant="outline">Unpublished</Badge>;
}

// ---------------------------------------------------------------------------
// Stat tile: label, value, optional context line.
// ---------------------------------------------------------------------------

interface StatTileProps {
  label: string;
  value: string | undefined;
  detail?: string;
}

export function StatTile({ label, value, detail }: StatTileProps) {
  return (
    <div className="rounded-2xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      {value === undefined ? (
        <Skeleton className="mt-1.5 h-7 w-16" />
      ) : (
        <p className="mt-1 text-2xl leading-tight font-semibold tabular-nums">{value}</p>
      )}
      {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Event names in plain language.
// ---------------------------------------------------------------------------

const EVENT_LABELS: Record<string, string> = {
  "user.signed_up": "Signed up",
  "user.email_confirmed": "Confirmed email",
  "user.signed_in": "Signed in",
  "user.email_changed": "Changed email",
  "user.suspended": "Account suspended",
  "user.reactivated": "Account reactivated",
  "user.role_changed": "Role changed",
  "project.created": "Created project",
  "project.renamed": "Renamed project",
  "project.duplicated": "Duplicated project",
  "project.deleted": "Deleted project",
  "product.created": "Added product",
  "product.deleted": "Deleted product",
  "product.status_changed": "Changed product status",
  "model.uploaded": "Uploaded 3D model",
  "model.replaced": "Replaced 3D model",
  "ar.generated": "Generated AR model",
  "ar.removed": "Removed AR model",
  "site.published": "Published website",
  "site.unpublished": "Unpublished website",
  "site.taken_down": "Website taken down",
  "site.restored": "Website restored",
  "ai.materials": "Used AI materials",
};

export function eventLabel(action: string): string {
  return EVENT_LABELS[action] ?? action;
}

const ADMIN_ACTION_LABELS: Record<string, string> = {
  "user.suspend": "Suspended account",
  "user.reactivate": "Reactivated account",
  "user.make_admin": "Made admin",
  "user.remove_admin": "Removed admin access",
  "site.take_down": "Took down website",
  "site.restore": "Restored website",
  "user.set_ai_limit": "Changed AI limit",
};

export function adminActionLabel(action: string): string {
  return ADMIN_ACTION_LABELS[action] ?? action;
}

/** The event groups offered as filters. */
export const EVENT_GROUPS = [
  { value: "", label: "All activity" },
  { value: "user", label: "Accounts & sign-ins" },
  { value: "project", label: "Projects" },
  { value: "product", label: "Products" },
  { value: "model", label: "3D models" },
  { value: "ar", label: "AR" },
  { value: "ai", label: "AI" },
  { value: "site", label: "Websites" },
] as const;

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** When set, a reason (1–500 characters) is required and passed to onConfirm. */
  reasonLabel?: string;
  reasonPlaceholder?: string;
  onConfirm: (reason: string) => Promise<unknown>;
}

/** Confirmation for an admin action, optionally asking for the reason that is logged with it. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive,
  reasonLabel,
  reasonPlaceholder,
  onConfirm,
}: ConfirmDialogProps) {
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsReason = Boolean(reasonLabel);
  const trimmed = reason.trim();
  const reasonValid = !needsReason || (trimmed.length > 0 && trimmed.length <= 500);

  function close(next: boolean) {
    if (pending) return;
    if (!next) {
      setReason("");
      setError(null);
    }
    onOpenChange(next);
  }

  async function confirm() {
    if (!reasonValid) return;
    setPending(true);
    setError(null);
    try {
      await onConfirm(trimmed);
      setReason("");
      onOpenChange(false);
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={close}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && <FormAlert>{error}</FormAlert>}
        {needsReason && (
          <div className="space-y-1.5">
            <label htmlFor="admin-reason" className="text-sm font-medium">
              {reasonLabel}
            </label>
            <Textarea
              id="admin-reason"
              value={reason}
              maxLength={500}
              rows={3}
              placeholder={reasonPlaceholder}
              onChange={(event) => setReason(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              The account owner sees this. {500 - reason.length} characters left.
            </p>
          </div>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
            disabled={pending || !reasonValid}
            aria-busy={pending}
          >
            {pending ? "Working…" : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------

/** Horizontally scrollable table frame with the admin table styles. */
export function DataTable({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-2xl border bg-card", className)}>
      <table className="w-full min-w-[720px] text-left text-sm [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_tbody_tr]:border-t [&_tbody_tr:hover]:bg-muted/40">
        {children}
      </table>
    </div>
  );
}

interface PagerProps {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}

export function Pager({ offset, limit, total, onChange }: PagerProps) {
  if (total <= limit) return null;
  const from = offset + 1;
  const to = Math.min(offset + limit, total);
  return (
    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
      <span className="tabular-nums">
        {from}–{to} of {total}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          Previous
        </Button>
        <Button variant="outline" size="sm" disabled={to >= total} onClick={() => onChange(offset + limit)}>
          Next
        </Button>
      </div>
    </div>
  );
}
