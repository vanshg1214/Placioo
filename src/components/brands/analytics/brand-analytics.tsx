"use client";

import { BarChart3 } from "lucide-react";
import { useMemo, useState } from "react";

import { QueryError } from "@/components/layout/query-error";
import { Segmented } from "@/components/share/controls";
import { Skeleton } from "@/components/ui/skeleton";
import { useBrand, useBrandStats } from "@/hooks/use-brands";
import { useLiveBrandSite } from "@/hooks/use-catalog";
import { SOURCE_LABELS, summarize, type StatsSummary, type Totals } from "@/lib/analytics/events";
import { cn } from "@/lib/utils";
import { formatDay, SERIES, TrendChart } from "./trend-chart";

const PERIODS = [
  { value: 7, label: "Last 7 days" },
  { value: 30, label: "Last 30 days" },
  { value: 90, label: "Last 90 days" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const number = new Intl.NumberFormat("en-GB");
const compact = (value: number) =>
  value >= 10_000 ? new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 }).format(value) : number.format(value);
const percent = (value: number | null) => (value === null ? "–" : `${(value * 100).toFixed(value > 0 && value < 0.1 ? 1 : 0)}%`);
const rate = (t: Totals) => (t.views > 0 ? Math.min(1, t.arStarts / t.views) : null);

/** How a brand's products are doing: views, 3D interactions and AR starts, by day, source and product. */
export function BrandAnalytics({ brandId }: { brandId: string }) {
  const [days, setDays] = useState<Period>(30);
  const brand = useBrand(brandId);
  const stats = useBrandStats(brandId, days);
  const site = useLiveBrandSite(brand.data?.slug ?? null);

  // Recomputed per render (not memoised on the date) so a page left open rolls over at midnight UTC.
  const summary = stats.data ? summarize(stats.data, days) : null;
  const names = useMemo(() => {
    const map = new Map<string, { name: string; collection: string }>();
    for (const collection of site.data?.collections ?? []) {
      for (const product of collection.products) map.set(product.id, { name: product.name, collection: collection.site.name });
    }
    return map;
  }, [site.data]);

  if (stats.error) return <QueryError error={stats.error} onRetry={() => void stats.refetch()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="w-full max-w-md">
          <Segmented label="Period" value={days} options={PERIODS} onChange={setDays} />
        </div>
        <p className="text-xs text-muted-foreground">Counted without cookies or personal data. Times are UTC.</p>
      </div>

      {!summary ? (
        <AnalyticsSkeleton />
      ) : (
        <div className={cn("space-y-6 transition-opacity", stats.isPlaceholderData && "opacity-60")}>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label="Views" value={compact(summary.totals.views)} />
            <Tile label="3D interactions" value={compact(summary.totals.interactions)} hint="Turned or zoomed the model" />
            <Tile label="AR starts" value={compact(summary.totals.arStarts)} hint="Placed it in their room" />
            <Tile label="AR rate" value={percent(summary.arRate)} hint="AR starts per view" />
          </dl>

          {summary.totals.views + summary.totals.interactions + summary.totals.arStarts === 0 ? (
            <EmptyState days={days} />
          ) : (
            <>
              <TrendCard summary={summary} />
              <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                <SourcesCard summary={summary} />
                <ProductsCard summary={summary} names={names} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1.5 text-[1.75rem] leading-none font-semibold tracking-[-0.02em]">{value}</dd>
      {hint && <dd className="mt-2 text-xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

function EmptyState({ days }: { days: number }) {
  return (
    <section className="flex flex-col items-center rounded-xl border border-dashed px-6 py-14 text-center">
      <span className="flex size-10 items-center justify-center rounded-lg bg-muted">
        <BarChart3 className="size-5" aria-hidden />
      </span>
      <h2 className="mt-4 font-semibold">No visits in the last {days} days</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground">
        Numbers appear here as soon as people open the links, scan the QR codes, or use the 3D viewer, AR button or widget on a website.
      </p>
    </section>
  );
}

function TrendCard({ summary }: { summary: StatsSummary }) {
  const [table, setTable] = useState(false);
  return (
    <section aria-labelledby="trend-heading" className="rounded-xl border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="trend-heading" className="font-semibold">
          Views and AR starts by day
        </h2>
        <div className="flex items-center gap-4">
          <ul className="flex items-center gap-4 text-sm" aria-label="Legend">
            {SERIES.map((series) => (
              <li key={series.key} className="flex items-center gap-2">
                <span className="h-0.5 w-4 rounded-full" style={{ background: series.color }} aria-hidden />
                {series.label}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setTable((value) => !value)}
            aria-pressed={table}
            className="rounded-md px-2 py-1 text-sm font-medium text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {table ? "Show chart" : "Show table"}
          </button>
        </div>
      </div>
      {table ? (
        <div className="max-h-80 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted/80 text-left text-muted-foreground backdrop-blur">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Views</th>
                <th className="px-3 py-2 text-right font-medium">3D interactions</th>
                <th className="px-3 py-2 text-right font-medium">AR starts</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {summary.daily.toReversed().map((d) => (
                <tr key={d.day} className="border-t">
                  <td className="px-3 py-1.5">{formatDay(d.day, true)}</td>
                  <td className="px-3 py-1.5 text-right">{number.format(d.views)}</td>
                  <td className="px-3 py-1.5 text-right">{number.format(d.interactions)}</td>
                  <td className="px-3 py-1.5 text-right">{number.format(d.arStarts)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <TrendChart daily={summary.daily} />
      )}
    </section>
  );
}

/** Ranked bars, one hue: views per source, largest first. */
function SourcesCard({ summary }: { summary: StatsSummary }) {
  const max = Math.max(1, ...summary.bySource.map((s) => s.views));
  return (
    <section aria-labelledby="sources-heading" className="rounded-xl border bg-card p-5">
      <h2 id="sources-heading" className="font-semibold">
        Where visitors came from
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Views by where people saw the product.</p>
      <ul className="mt-5 space-y-4">
        {summary.bySource.map((s) => (
          <li key={s.source}>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{SOURCE_LABELS[s.source]}</span>
              <span className="text-xs text-muted-foreground">
                {number.format(s.arStarts)} AR {s.arStarts === 1 ? "start" : "starts"}
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <div className="h-4 flex-1">
                <div
                  className="h-full rounded-r-[4px] bg-[#257de0]"
                  style={{ width: `${Math.max(s.views > 0 ? 1.5 : 0, (s.views / max) * 100)}%` }}
                  role="presentation"
                />
              </div>
              <span className="w-12 text-right text-sm font-semibold tabular-nums">{number.format(s.views)}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProductsCard({ summary, names }: { summary: StatsSummary; names: Map<string, { name: string; collection: string }> }) {
  return (
    <section aria-labelledby="products-heading" className="overflow-hidden rounded-xl border bg-card">
      <h2 id="products-heading" className="px-5 pt-5 font-semibold">
        Products
      </h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="text-left text-muted-foreground">
            <tr className="border-b">
              <th className="px-5 py-2 font-medium">Product</th>
              <th className="px-3 py-2 text-right font-medium">Views</th>
              <th className="px-3 py-2 text-right font-medium whitespace-nowrap">3D interactions</th>
              <th className="px-3 py-2 text-right font-medium whitespace-nowrap">AR starts</th>
              <th className="py-2 pr-5 pl-3 text-right font-medium whitespace-nowrap">AR rate</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {summary.byProduct.map((p) => {
              const known = names.get(p.productId);
              return (
                <tr key={p.productId} className="border-b last:border-b-0">
                  <td className="px-5 py-2.5">
                    <span className="block font-medium">{known?.name ?? p.productSlug}</span>
                    <span className="block text-xs text-muted-foreground">{known ? known.collection : "No longer live"}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{number.format(p.views)}</td>
                  <td className="px-3 py-2.5 text-right">{number.format(p.interactions)}</td>
                  <td className="px-3 py-2.5 text-right">{number.format(p.arStarts)}</td>
                  <td className="py-2.5 pr-5 pl-3 text-right">{percent(rate(p))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function AnalyticsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
