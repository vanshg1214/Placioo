"use client";

import { ChevronDown, CircleHelp, Grid3x3, Scan } from "lucide-react";
import { useMemo } from "react";

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip } from "@/components/ui/tooltip";
import { CAMERA_VIEWS, sizeOf, transformedBounds } from "@/lib/editor/geometry";
import { cn } from "@/lib/utils";
import { formatCompact, formatDimensions } from "@/lib/utils/format";
import { useEditor, useEditorApi, useScene } from "./editor-context";

/** Floating surface used by every viewport control, so they read as one family. */
export const FLOAT =
  "rounded-lg border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.05),0_4px_14px_-4px_rgba(0,0,0,0.08)]";

const ICON_BUTTON =
  "flex size-7 shrink-0 items-center justify-center rounded-md text-[#6a6a72] outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40 [&_svg]:size-4";

/** View controls (top) and the live size readout drawn over the 3D viewport. */
export function ViewportOverlays({ triangles, onShowShortcuts }: { triangles: number | null; onShowShortcuts: () => void }) {
  const { update } = useEditorApi();
  const setView = useScene((state) => state.setView);
  const nativeBounds = useScene((state) => state.nativeBounds);
  const transform = useEditor((state) => state.config.transform);
  const grid = useEditor((state) => state.config.view.grid);

  const size = useMemo(
    () => (nativeBounds ? sizeOf(transformedBounds(nativeBounds, transform)) : null),
    [nativeBounds, transform],
  );

  const toggleGrid = () => update((draft) => void (draft.view.grid = !draft.view.grid));

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3">
      {/* Size readout */}
      <div className="hidden min-w-0 flex-1 sm:block">
        {size && (
          <Tooltip content={triangles !== null ? `Real-world size. Model detail: ${formatCompact(triangles)} triangles` : "Real-world size"} side="bottom" align="start">
            <span
              tabIndex={0}
              className="pointer-events-auto inline-flex h-7 items-center rounded-md bg-white/70 px-2.5 text-xs font-medium tabular-nums text-[#55555c] outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {formatDimensions(size)}
            </span>
          </Tooltip>
        )}
      </div>

      {/* View toolbar */}
      <div role="toolbar" aria-label="Viewport" className={cn(FLOAT, "pointer-events-auto flex items-center gap-0.5 p-0.5")}>
        <div className="hidden items-center gap-0.5 md:flex">
          {CAMERA_VIEWS.map((view) => (
            <button
              key={view.id}
              type="button"
              disabled={!setView}
              onClick={() => setView?.(view.id)}
              className="h-7 shrink-0 rounded-md px-2.5 text-xs font-medium text-[#55555c] outline-none transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-40"
            >
              {view.label}
            </button>
          ))}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <button
                type="button"
                className="flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-[#55555c] outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-brand md:hidden"
              />
            }
          >
            View <ChevronDown className="size-3.5" aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-36">
            {CAMERA_VIEWS.map((view) => (
              <DropdownMenuItem key={view.id} disabled={!setView} onClick={() => setView?.(view.id)}>
                {view.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        <span className="mx-0.5 h-4 w-px shrink-0 bg-border" aria-hidden />

        <Tooltip content="Fit model to view" shortcut="F" side="bottom">
          <button type="button" disabled={!setView} onClick={() => setView?.("three-quarter")} aria-label="Fit model to view" className={ICON_BUTTON}>
            <Scan />
          </button>
        </Tooltip>
        <Tooltip content={grid ? "Hide grid" : "Show grid"} shortcut="G" side="bottom">
          <button
            type="button"
            aria-pressed={grid}
            aria-label="Show grid"
            onClick={toggleGrid}
            className={cn(ICON_BUTTON, grid && "bg-secondary text-foreground")}
          >
            <Grid3x3 />
          </button>
        </Tooltip>
      </div>

      {/* Help */}
      <div className="flex min-w-0 flex-1 justify-end">
        <Tooltip content="Drag to orbit, right-drag to pan, scroll to zoom. Click for all shortcuts." side="bottom" align="end">
          <button type="button" onClick={onShowShortcuts} aria-label="Viewport controls and shortcuts" className={cn(FLOAT, ICON_BUTTON, "pointer-events-auto size-8")}>
            <CircleHelp />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
