"use client";

import { useEffect, useRef, useState } from "react";

import type { StatsSummary } from "@/lib/analytics/events";

/** Categorical slots 1 and 2 of the validated chart palette. */
export const SERIES = [
  { key: "views", label: "Views", color: "#257de0" },
  { key: "arStarts", label: "AR starts", color: "#f47230" },
] as const;

const HEIGHT = 240;
const MARGIN = { top: 16, right: 20, bottom: 28, left: 44 };
const GRID = "#e4e4e7";
const TEXT_SECONDARY = "#71717a";

const dayLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
export const formatDay = (day: string, long = false) => (long ? longDay : dayLabel).format(new Date(`${day}T00:00:00Z`));
const number = new Intl.NumberFormat("en-GB");

/** A clean axis top and step: 0, 5, 10… or 0, 200, 400… */
export function niceScale(max: number): { top: number; step: number } {
  if (max <= 4) return { top: 4, step: 1 };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  return { top: Math.ceil(max / step) * step, step };
}

const tick = (value: number) => (value >= 10_000 ? `${Math.round(value / 1000)}K` : number.format(value));

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Views and AR starts per day: two lines on one axis, with a crosshair readout. */
export function TrendChart({ daily }: { daily: StatsSummary["daily"] }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(1, ...daily.flatMap((d) => [d.views, d.arStarts]));
  const { top, step } = niceScale(max);
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = (i: number) => MARGIN.left + (daily.length <= 1 ? plotWidth / 2 : (i / (daily.length - 1)) * plotWidth);
  const y = (v: number) => MARGIN.top + plotHeight - (v / top) * plotHeight;
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.max(1, Math.ceil(daily.length / Math.max(2, Math.floor(plotWidth / 72))));
  const last = daily.length - 1;

  function nearest(clientX: number, svg: SVGSVGElement) {
    const left = svg.getBoundingClientRect().left;
    const fraction = (clientX - left - MARGIN.left) / Math.max(1, plotWidth);
    return Math.min(last, Math.max(0, Math.round(fraction * last)));
  }

  const point = active === null ? null : daily[active];
  const tooltipLeft = active === null ? 0 : Math.min(Math.max(x(active), 80), width - 80);

  return (
    <div ref={box} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Views and AR starts per day, ${formatDay(daily[0].day)} to ${formatDay(daily[last].day)}. Use the arrow keys to read each day.`}
          tabIndex={0}
          className="block rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          onPointerMove={(event) => setActive(nearest(event.clientX, event.currentTarget))}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((current) => current ?? last)}
          onBlur={() => setActive(null)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") setActive((i) => Math.max(0, (i ?? last) - 1));
            else if (event.key === "ArrowRight") setActive((i) => Math.min(last, (i ?? last) + 1));
            else if (event.key === "Home") setActive(0);
            else if (event.key === "End") setActive(last);
            else return;
            event.preventDefault();
          }}
        >
          {ticks.map((value) => (
            <g key={value}>
              <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(value)} y2={y(value)} stroke={GRID} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={MARGIN.left - 8} y={y(value)} dy="0.32em" textAnchor="end" fontSize={11} fill={TEXT_SECONDARY} className="tabular-nums">
                {tick(value)}
              </text>
            </g>
          ))}
          {daily.map((d, i) =>
            i % labelEvery === 0 || i === last ? (
              (i === last || last - i >= labelEvery / 2) && (
                <text key={d.day} x={x(i)} y={HEIGHT - 8} textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"} fontSize={11} fill={TEXT_SECONDARY}>
                  {formatDay(d.day)}
                </text>
              )
            ) : null,
          )}

          {active !== null && (
            <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={MARGIN.top + plotHeight} stroke="#a1a1aa" strokeWidth={1} shapeRendering="crispEdges" />
          )}

          {SERIES.map((series) => (
            <g key={series.key}>
              <polyline
                points={daily.map((d, i) => `${x(i)},${y(d[series.key])}`).join(" ")}
                fill="none"
                stroke={series.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {(active === null ? [last] : [active]).map((i) => (
                <circle key={i} cx={x(i)} cy={y(daily[i][series.key])} r={4} fill={series.color} stroke="#ffffff" strokeWidth={2} />
              ))}
            </g>
          ))}
        </svg>
      )}

      {point && (
        <div
          role="status"
          className="pointer-events-none absolute top-0 z-10 min-w-36 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-sm shadow-md"
          style={{ left: tooltipLeft }}
        >
          <p className="text-xs text-muted-foreground">{formatDay(point.day, true)}</p>
          {SERIES.map((series) => (
            <p key={series.key} className="mt-1 flex items-center gap-2">
              <span className="h-0.5 w-3 rounded-full" style={{ background: series.color }} aria-hidden />
              <span className="font-semibold tabular-nums">{number.format(point[series.key])}</span>
              <span className="text-muted-foreground">{series.label}</span>
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
