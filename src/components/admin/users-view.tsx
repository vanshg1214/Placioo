"use client";

import { Download, Search, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/layout/empty-state";
import { QueryError } from "@/components/layout/query-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAdminAccounts } from "@/hooks/use-admin";
import { ROUTES } from "@/lib/constants";
import { getBackend } from "@/lib/data";
import { getErrorMessage } from "@/lib/errors";
import { formatBytes, formatDate, formatRelativeTime } from "@/lib/utils/format";
import { accountsToCsv } from "@/lib/admin/csv";
import type { AccountFilter, AccountSort } from "@/types/admin";
import { AccountStatusBadge, DataTable, Pager, RoleBadge } from "./admin-ui";

const PAGE_SIZE = 25;
const EXPORT_LIMIT = 500;

const SORTS: Array<{ value: AccountSort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "last_active", label: "Recently active" },
  { value: "most_products", label: "Most products" },
  { value: "most_published", label: "Most published products" },
  { value: "most_storage", label: "Most storage" },
];

const FILTERS: Array<{ value: AccountFilter; label: string }> = [
  { value: "", label: "All accounts" },
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "admin", label: "Admins" },
];

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function AdminUsersView() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<AccountFilter>("");
  const [sort, setSort] = useState<AccountSort>("newest");
  const [exporting, setExporting] = useState(false);
  const debouncedSearch = useDebounced(search.trim());

  // The page belongs to one search/filter/sort: changing any of them starts from the first page.
  const listKey = JSON.stringify([debouncedSearch, filter, sort]);
  const [page, setPage] = useState({ key: listKey, offset: 0 });
  const offset = page.key === listKey ? page.offset : 0;
  const setOffset = (next: number) => setPage({ key: listKey, offset: next });

  const query = { search: debouncedSearch, filter, sort, limit: PAGE_SIZE, offset };
  const { data, error, refetch, isPending, isPlaceholderData } = useAdminAccounts(query);

  async function handleExport() {
    setExporting(true);
    try {
      const result = await getBackend().admin.listAccounts({ search: debouncedSearch, filter, sort, limit: EXPORT_LIMIT, offset: 0 });
      const blob = new Blob([`﻿${accountsToCsv(result.items)}`], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `accounts-${new Date().toISOString().slice(0, 10)}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      if (result.total > EXPORT_LIMIT) toast.info(`Exported the first ${EXPORT_LIMIT} of ${result.total} accounts. Narrow the search to export the rest.`);
    } catch (cause) {
      toast.error(getErrorMessage(cause));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by email, name or company"
            aria-label="Search accounts"
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <NativeSelect aria-label="Filter accounts" value={filter} onChange={(e) => setFilter(e.target.value as AccountFilter)}>
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </NativeSelect>
          <NativeSelect aria-label="Sort accounts" value={sort} onChange={(e) => setSort(e.target.value as AccountSort)}>
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect>
          <Button variant="outline" onClick={handleExport} disabled={exporting || !data?.total}>
            <Download /> {exporting ? "Exporting…" : "Export CSV"}
          </Button>
        </div>
      </div>

      {error ? (
        <QueryError error={error} onRetry={() => refetch()} />
      ) : isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : data.total === 0 ? (
        <EmptyState icon={Users} title="No accounts found" description="Try a different search or filter." />
      ) : (
        <>
          <DataTable className={isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
            <thead>
              <tr>
                <th>Account</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Last sign-in</th>
                <th className="text-right">Projects</th>
                <th className="text-right">Products</th>
                <th className="text-right">AR-ready</th>
                <th className="text-right">Live sites</th>
                <th className="text-right">Published</th>
                <th className="text-right">Storage</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((account) => (
                <tr key={account.id}>
                  <td className="max-w-64">
                    <Link href={ROUTES.adminUser(account.id)} className="block truncate font-medium hover:text-primary hover:underline">
                      {account.fullName ?? account.email}
                    </Link>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[account.fullName ? account.email : null, account.companyName].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td>
                    <span className="flex flex-wrap gap-1">
                      <AccountStatusBadge status={account.status} />
                      <RoleBadge role={account.role} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap text-muted-foreground">{formatDate(account.createdAt)}</td>
                  <td className="whitespace-nowrap text-muted-foreground">
                    {account.lastSignInAt ? formatRelativeTime(account.lastSignInAt) : "Never"}
                  </td>
                  <td className="text-right tabular-nums">{account.stats.projects}</td>
                  <td className="text-right tabular-nums">{account.stats.products}</td>
                  <td className="text-right tabular-nums">{account.stats.arReady}</td>
                  <td className="text-right tabular-nums">{account.stats.liveSites}</td>
                  <td className="text-right tabular-nums">{account.stats.publishedProducts}</td>
                  <td className="text-right whitespace-nowrap tabular-nums">{formatBytes(account.stats.storageBytes)}</td>
                </tr>
              ))}
            </tbody>
          </DataTable>
          <Pager offset={offset} limit={PAGE_SIZE} total={data.total} onChange={setOffset} />
        </>
      )}
    </div>
  );
}
